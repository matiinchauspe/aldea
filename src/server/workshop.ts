import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  lastActivity,
  parseBaton,
  routeBatons,
  toEffort,
  type Baton,
  type Effort,
  type LastActivity,
  type NextTicket,
} from "../model/notebook";
import { harnessFolder } from "../model/shell";
import { batonFiles, handoffsDir } from "./handoffs";
import { FRAGUA_LABEL, parsePulls, refusal, type Pull, type PullAction } from "../model/pulls";
import type { Source } from "../model/source";
import {
  markAgents,
  nextTakeable,
  openTickets,
  parseArtifacts,
  type ArtifactFile,
  type Ticket,
  type TicketList,
  type TicketSource,
} from "../model/tickets";
import type { Board } from "../model/board";
import type { Sheet } from "../model/sheet";
import type { PlateFacts } from "../model/plates";
import type { WorkshopSources } from "../model/urgency";
import { projectName, type Village } from "../model/village";
import { parseIssues, parseOrigin } from "../model/issues";
import { gitCommonDir, gitOrigin, type IssueLister, type LockChecker, type PullActions, type PullLister } from "./github";
import { repoDir } from "./shell";
import { fetchOpenIssues, type Fetcher } from "./linear";

export interface WorkshopPayload {
  /** Absent for the Outskirts, which hold batons and nothing else. */
  project?: string;
  name: string;
  notebook: { efforts: Source<Effort[]>; next: Source<NextTicket | undefined>; lastActivity?: LastActivity };
  tickets: TicketList;
  pulls: Source<Pull[]>;
  /** Gates the Fragua button; false when the check was skipped, or failed with no earlier answer. */
  fragua: boolean;
  repo?: string;
  sources?: WorkshopSources;
}

export interface Snapshot {
  village: Village;
  board: Board;
  sheet: Sheet;
}

export interface WorkshopOptions {
  /** The Yunque workspace root, which holds `.yun/`. Without it batons and artifact tickets are unavailable. */
  workspace?: string;
  linearKey?: string;
  fetcher?: Fetcher;
  listPulls?: PullLister;
  listIssues?: IssueLister;
  lockChecker?: LockChecker;
  pullActions?: PullActions;
  gitRoot?(dir: string): Promise<string | undefined>;
  origin?(dir: string): Promise<string | undefined>;
  commonDir?(dir: string): Promise<string | undefined>;
  /** How long a Linear, `gh` or `git origin` answer is reused, and a failed lock check; the manual refresh skips it. */
  ttlMs?: number;
  /** The lock rarely changes, so a found or missing lock is cached far longer than `ttlMs`. */
  lockTtlMs?: number;
}

export type ActionResult = { ok: true } | { ok: false; status: 404 | 409 | 502 | 503; error: string };

const unavailable = (error: unknown): { status: "unavailable"; reason: string } => ({
  status: "unavailable",
  reason: error instanceof Error ? error.message : String(error),
});

function readBatons(workspace: string): Baton[] {
  return batonFiles(workspace).map((file) => {
    const path = join(handoffsDir(workspace), file);
    return parseBaton(file, readFileSync(path, "utf8"), statSync(path).mtimeMs);
  });
}

function readArtifacts(workspace: string, folder: string): ArtifactFile[] {
  const root = join(workspace, ".yun", "artifacts", folder);
  if (!existsSync(root)) return [];
  const files: ArtifactFile[] = [];
  const read = (dir: string, feature: string, kind: ArtifactFile["kind"]) => {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".md")) continue;
      const own = file === "map.md" ? "map" : kind;
      files.push({ feature, kind: own, file, text: readFileSync(join(dir, file), "utf8") });
    }
  };
  for (const feature of readdirSync(root)) {
    const dir = join(root, feature);
    if (!statSync(dir).isDirectory()) continue;
    read(dir, feature, "implementation");
    if (existsSync(join(dir, "decisions"))) read(join(dir, "decisions"), feature, "decision");
  }
  return files;
}

function unite(parts: { source: TicketSource; list: Source<Ticket[]> }[]): TicketList {
  const united: TicketList = { items: [], unavailable: [] };
  for (const { source, list } of parts) {
    if (list.status === "ok") united.items.push(...list.items);
    else if (list.status === "unavailable") united.unavailable.push({ source, reason: list.reason });
  }
  return united;
}

export function createWorkshopService(options: WorkshopOptions) {
  const { workspace } = options;

  /** An unlabelled session's project is its git root path, which must never reach `.yun/artifacts/` or the panel's sources. */
  const artifactsFolder = (entry: { artifacts?: string } | undefined, project: string): string => {
    if (entry?.artifacts !== undefined) return entry.artifacts;
    if (!project.startsWith("/") || workspace === undefined) return projectName(project);
    return harnessFolder(project, [...new Set([workspace, real(workspace)])]);
  };
  const fetcher: Fetcher = options.fetcher ?? ((url, init) => fetch(url, init));
  const ttl = options.ttlMs ?? 60_000;
  const lockTtl = options.lockTtlMs ?? 10 * 60_000;
  const cache = new Map<string, { until: number; value: Source<unknown> }>();

  /** A failed reload of a `lasting` answer keeps the last ok one, so a gh hiccup never reads as an absence. */
  async function cached<T>(key: string, refresh: boolean, load: () => Promise<T>, lasting?: number): Promise<Source<T>> {
    const hit = cache.get(key);
    if (!refresh && hit && Date.now() < hit.until) return hit.value as Source<T>;
    let value: Source<T>;
    try {
      value = { status: "ok", items: await load() };
      cache.set(key, { until: Date.now() + (lasting ?? ttl), value });
    } catch (error) {
      value = lasting !== undefined && hit?.value.status === "ok" ? (hit.value as Source<T>) : unavailable(error);
      cache.set(key, { until: Date.now() + ttl, value });
    }
    return value;
  }

  const origins = new Map<string, { at: number; url: string | undefined }>();
  async function origin(dir: string, refresh: boolean): Promise<string | undefined> {
    const hit = origins.get(dir);
    if (!refresh && hit && Date.now() - hit.at < ttl) return hit.url;
    const url = await (options.origin ?? gitOrigin)(dir);
    origins.set(dir, { at: Date.now(), url });
    return url;
  }

  const real = (path: string) => {
    try {
      return realpathSync(path);
    } catch {
      return path;
    }
  };

  const commonDir = options.commonDir ?? gitCommonDir;
  function remembered<T>(promise: Promise<T>, forget: () => void): Promise<T> {
    promise.catch(forget);
    return promise;
  }
  let wrapperCommon: Promise<string | undefined> | undefined;
  const verdicts = new Map<string, Promise<boolean>>();

  /** A worktree shares the wrapper's `origin`, so deducing it would show the wrapper's issues and PRs as its own. */
  function wrapperWorktree(dir: string): Promise<boolean> {
    if (workspace === undefined || real(dir) === real(workspace)) return Promise.resolve(false);
    const known = verdicts.get(dir);
    if (known) return known;
    wrapperCommon ??= remembered(commonDir(workspace), () => (wrapperCommon = undefined));
    const verdict = Promise.all([commonDir(dir), wrapperCommon]).then(
      ([own, wrapper]) => own !== undefined && wrapper !== undefined && real(own) === real(wrapper),
    );
    verdicts.set(dir, remembered(verdict, () => verdicts.delete(dir)));
    return verdict;
  }

  async function githubRepo(snapshot: Snapshot, project: string, refresh: boolean): Promise<string | { reason: string } | undefined> {
    const named = snapshot.sheet.get(project)?.repo;
    if (named !== undefined) return named;
    let skipped = false;
    // Only session roots are skipped: a sheet's `path` is chosen, a session root is just where an agent ran.
    const skipRoot = async (root: string) => {
      const wrapped = await wrapperWorktree(root);
      skipped ||= wrapped;
      return wrapped;
    };
    const dir = await repoDir(snapshot, project, { workspace, gitRoot: options.gitRoot, skipRoot });
    if (dir === undefined) return { reason: "no-repo" };
    // A wrapper worktree is no repo of its own, which is none rather than a lookup that failed.
    if ("reason" in dir) return skipped ? undefined : { reason: dir.reason };
    return parseOrigin((await origin(dir.cwd, refresh)) ?? "");
  }

  function fromRepo<T>(
    repo: string | { reason: string } | undefined,
    key: string,
    refresh: boolean,
    load: (repo: string) => Promise<T>,
  ): Promise<Source<T>> | Source<T> {
    if (repo === undefined) return { status: "none" };
    if (typeof repo !== "string") return { status: "unavailable", reason: repo.reason };
    return cached(`${key}:${repo}`, refresh, () => load(repo));
  }

  const noWorkspace = { status: "unavailable", reason: "ALDEA_WORKSPACE is not set" } as const;

  function efforts(snapshot: Snapshot, project: string | undefined): Source<Effort[]> {
    if (workspace === undefined) return noWorkspace;
    try {
      const routed = routeBatons(readBatons(workspace), snapshot.village.workshops);
      const batons = project === undefined ? routed.outskirts : (routed.byProject.get(project) ?? []);
      return { status: "ok", items: batons.map(toEffort) };
    } catch (error) {
      return unavailable(error);
    }
  }

  function artifacts(folder: string): { open: Ticket[]; next: NextTicket | undefined } | Error {
    if (workspace === undefined) return new Error(noWorkspace.reason);
    try {
      const { tickets, charted } = parseArtifacts(readArtifacts(workspace, folder));
      return { open: openTickets(tickets), next: nextTakeable(tickets, charted) };
    } catch (error) {
      return error instanceof Error ? error : new Error(String(error));
    }
  }

  const service = {
    folder: artifactsFolder,

    async workshop(
      snapshot: Snapshot,
      project: string | undefined,
      refresh: boolean,
    ): Promise<WorkshopPayload | undefined> {
      if (project === undefined) {
        return {
          name: "",
          notebook: { efforts: efforts(snapshot, undefined), next: { status: "none" } },
          tickets: { items: [], unavailable: [] },
          pulls: { status: "none" },
          fragua: false,
        };
      }
      const workshop = snapshot.village.workshops.find((w) => w.project === project);
      if (!workshop) return undefined;
      const entry = snapshot.sheet.get(project);

      const files = artifacts(artifactsFolder(entry, project));
      const next: Source<NextTicket | undefined> =
        files instanceof Error ? unavailable(files) : { status: "ok", items: files.next };

      const repo = await githubRepo(snapshot, project, refresh).catch((error: unknown) => ({ reason: unavailable(error).reason }));
      const team = entry?.linear;
      const tickets = markAgents(unite([
        {
          source: "linear",
          list:
            team === undefined
              ? { status: "none" }
              : await cached(`linear:${team}`, refresh, () => fetchOpenIssues(team, options.linearKey, fetcher)),
        },
        { source: "artifacts", list: files instanceof Error ? unavailable(files) : { status: "ok", items: files.open } },
        {
          source: "github",
          list: await fromRepo(repo, "issues", refresh, async (repo) => {
            if (!options.listIssues) throw new Error("gh is not available");
            return parseIssues(await options.listIssues(repo));
          }),
        },
      ]), snapshot.board.sessions, project);

      const pulls = await fromRepo(repo, "pulls", refresh, async (repo) => {
        if (!options.listPulls) throw new Error("gh is not available");
        return parsePulls(await options.listPulls(repo));
      });

      // Skipped with no open PRs: without one there is no button to show, so the call would be spent for nothing.
      let fragua = false;
      if (typeof repo === "string" && pulls.status === "ok" && pulls.items.length > 0 && options.lockChecker) {
        const check = options.lockChecker;
        const lock = await cached(`lock:${repo}`, refresh, () => check(repo), lockTtl);
        fragua = lock.status === "ok" && lock.items;
      }

      return {
        project,
        name: workshop.name,
        notebook: {
          efforts: efforts(snapshot, project),
          next,
          lastActivity: lastActivity(snapshot.board, snapshot.sheet, project),
        },
        tickets,
        pulls,
        fragua,
        ...(typeof repo === "string" && { repo }),
        sources: {
          ...(workspace !== undefined && { artifacts: artifactsFolder(entry, project) }),
          ...(typeof repo === "string" && { github: repo }),
          ...(team !== undefined && { linear: team }),
        },
      };
    },

    async repo(snapshot: Snapshot, project: string): Promise<string | undefined> {
      const repo = await githubRepo(snapshot, project, false);
      return typeof repo === "string" ? repo : undefined;
    },

    /**
     * Re-read: the panel's copy can be a minute old, and a merge must not rest on it.
     * The repo is resolved here, never taken from the client.
     */
    async actOnPull(snapshot: Snapshot, project: string, number: number, action: PullAction): Promise<ActionResult> {
      let repo: Awaited<ReturnType<typeof githubRepo>>;
      try {
        repo = await githubRepo(snapshot, project, false);
      } catch (error) {
        return { ok: false, status: 502, error: unavailable(error).reason };
      }
      if (typeof repo !== "string") return { ok: false, status: 404, error: "no GitHub repo for this project" };
      const { listPulls, pullActions, lockChecker } = options;
      if (!listPulls || !pullActions || (action === "fragua" && !lockChecker)) return { ok: false, status: 503, error: "gh is not available" };
      try {
        const pull = parsePulls(await listPulls(repo)).find((p) => p.number === number);
        if (!pull) return { ok: false, status: 404, error: `#${number} is not an open PR` };
        const why = refusal(pull, action);
        if (why) return { ok: false, status: 409, error: why };
        if (action === "fragua" && !(await lockChecker!(repo))) {
          cache.delete(`lock:${repo}`);
          return { ok: false, status: 409, error: `Fragua is not installed on ${repo}: no .fragua/lock` };
        }
        if (action === "merge") await pullActions.merge(repo, number);
        else await pullActions.addLabel(repo, number, FRAGUA_LABEL);
        return { ok: true };
      } catch (error) {
        return { ok: false, status: 502, error: unavailable(error).reason };
      } finally {
        cache.delete(`pulls:${repo}`);
      }
    },

    /** Reads the panels' cached answers, so the plates and the top bar cost no extra `gh` or Linear calls. */
    async plates(snapshot: Snapshot): Promise<Record<string, PlateFacts>> {
      const payloads = await Promise.all(snapshot.village.workshops.map((w) => service.workshop(snapshot, w.project, false)));
      const plates: Record<string, PlateFacts> = {};
      for (const payload of payloads) {
        if (!payload?.project) continue;
        plates[payload.project] = {
          board: payload.tickets.items.map((t) => t.afk === true),
          pulls:
            payload.pulls.status === "ok" ? payload.pulls.items.map(({ number, checks, draft }) => ({ number, checks, draft })) : [],
        };
      }
      return plates;
    },

    baton(file: string): string | undefined {
      if (workspace === undefined || !batonFiles(workspace).includes(file)) return undefined;
      return readFileSync(join(handoffsDir(workspace), file), "utf8");
    },
  };
  return service;
}
