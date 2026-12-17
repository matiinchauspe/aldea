import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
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
import { FRAGUA_LABEL, parsePulls, refusal, type Pull, type PullAction } from "../model/pulls";
import type { Source } from "../model/source";
import { nextTakeable, openTickets, parseArtifacts, type ArtifactFile, type Ticket } from "../model/tickets";
import type { Board } from "../model/board";
import type { Sheet } from "../model/sheet";
import type { PlateFacts } from "../model/plates";
import type { Village } from "../model/village";
import type { PullActions, PullLister } from "./github";
import { fetchOpenIssues, type Fetcher } from "./linear";

export interface WorkshopPayload {
  /** Absent for the Outskirts, which hold batons and nothing else. */
  project?: string;
  name: string;
  notebook: { efforts: Source<Effort[]>; next: Source<NextTicket | undefined>; lastActivity?: LastActivity };
  tickets: Source<Ticket[]>;
  pulls: Source<Pull[]>;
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
  pullActions?: PullActions;
  /** How long a Linear or `gh` answer is reused; the manual refresh skips it. */
  ttlMs?: number;
}

export type ActionResult = { ok: true } | { ok: false; status: 404 | 409 | 502 | 503; error: string };

const BATON_FILE = /^handoff-[\w.-]+\.md$/;

const unavailable = (error: unknown): { status: "unavailable"; reason: string } => ({
  status: "unavailable",
  reason: error instanceof Error ? error.message : String(error),
});

function readBatons(workspace: string): Baton[] {
  const dir = join(workspace, ".yun", "handoffs");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((file) => BATON_FILE.test(file))
    .map((file) => {
      const path = join(dir, file);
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

/** A project with another ticket source still reads its own-named folder, if one exists. */
function artifactsFolder(tickets: string | undefined, project: string): string {
  return tickets?.startsWith("artifacts:") ? tickets.slice("artifacts:".length) : project;
}

export function createWorkshopService(options: WorkshopOptions) {
  const { workspace } = options;
  const fetcher: Fetcher = options.fetcher ?? ((url, init) => fetch(url, init));
  const ttl = options.ttlMs ?? 60_000;
  const cache = new Map<string, { at: number; value: Source<unknown> }>();

  async function cached<T>(key: string, refresh: boolean, load: () => Promise<T>): Promise<Source<T>> {
    const hit = cache.get(key);
    if (!refresh && hit && Date.now() - hit.at < ttl) return hit.value as Source<T>;
    let value: Source<T>;
    try {
      value = { status: "ok", items: await load() };
    } catch (error) {
      value = unavailable(error);
    }
    cache.set(key, { at: Date.now(), value });
    return value;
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
    async workshop(
      snapshot: Snapshot,
      project: string | undefined,
      refresh: boolean,
    ): Promise<WorkshopPayload | undefined> {
      if (project === undefined) {
        return {
          name: "",
          notebook: { efforts: efforts(snapshot, undefined), next: { status: "none" } },
          tickets: { status: "none" },
          pulls: { status: "none" },
        };
      }
      const workshop = snapshot.village.workshops.find((w) => w.project === project);
      if (!workshop) return undefined;
      const entry = snapshot.sheet.get(project);
      const source = entry?.tickets;

      const folder = artifactsFolder(source, project);
      const files = artifacts(folder);
      const next: Source<NextTicket | undefined> =
        files instanceof Error
          ? source === undefined || source.startsWith("artifacts:")
            ? unavailable(files)
            : { status: "none" }
          : { status: "ok", items: files.next };

      let tickets: Source<Ticket[]>;
      if (source === undefined) tickets = { status: "none" };
      else if (source.startsWith("linear:")) {
        const team = source.slice("linear:".length);
        tickets = await cached(`linear:${team}`, refresh, () => fetchOpenIssues(team, options.linearKey, fetcher));
      } else tickets = files instanceof Error ? unavailable(files) : { status: "ok", items: files.open };

      const repo = entry?.repo;
      const pulls: Source<Pull[]> =
        repo === undefined
          ? { status: "none" }
          : await cached(`pulls:${repo}`, refresh, async () => {
              if (!options.listPulls) throw new Error("gh is not available");
              return parsePulls(await options.listPulls(repo));
            });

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
      };
    },

    /**
     * Re-read: the panel's copy can be a minute old, and a merge must not rest on it.
     * The repo comes from the sheet, never from the client.
     */
    async actOnPull(snapshot: Snapshot, project: string, number: number, action: PullAction): Promise<ActionResult> {
      const repo = snapshot.sheet.get(project)?.repo;
      if (repo === undefined) return { ok: false, status: 404, error: "no repo in the sheet for this project" };
      const { listPulls, pullActions } = options;
      if (!listPulls || !pullActions) return { ok: false, status: 503, error: "gh is not available" };
      try {
        const pull = parsePulls(await listPulls(repo)).find((p) => p.number === number);
        if (!pull) return { ok: false, status: 404, error: `#${number} is not an open PR` };
        const why = refusal(pull, action);
        if (why) return { ok: false, status: 409, error: why };
        if (action === "merge") await pullActions.merge(repo, number);
        else await pullActions.addLabel(repo, number, FRAGUA_LABEL);
        return { ok: true };
      } catch (error) {
        return { ok: false, status: 502, error: error instanceof Error ? error.message : String(error) };
      } finally {
        cache.delete(`pulls:${repo}`);
      }
    },

    /** Reads the panels' cached sources, so the plates and the top bar cost no extra `gh` or Linear calls. */
    async plates(snapshot: Snapshot): Promise<Record<string, PlateFacts>> {
      const payloads = await Promise.all(snapshot.village.workshops.map((w) => service.workshop(snapshot, w.project, false)));
      const plates: Record<string, PlateFacts> = {};
      for (const payload of payloads) {
        if (!payload?.project) continue;
        plates[payload.project] = {
          source: snapshot.sheet.get(payload.project)?.tickets,
          tickets: payload.tickets.status === "ok" ? payload.tickets.items.length : undefined,
          board: payload.tickets.status === "ok" ? payload.tickets.items.map((t) => t.afk === true) : [],
          pulls:
            payload.pulls.status === "ok" ? payload.pulls.items.map(({ number, checks, draft }) => ({ number, checks, draft })) : [],
        };
      }
      return plates;
    },

    async totals(snapshot: Snapshot): Promise<{ pulls: number; tickets: number }> {
      let pulls = 0;
      let tickets = 0;
      for (const plate of Object.values(await service.plates(snapshot))) {
        pulls += plate.pulls.length;
        tickets += plate.tickets ?? 0;
      }
      return { pulls, tickets };
    },

    /** The name is matched against the real listing, never joined into a path. */
    baton(file: string): string | undefined {
      if (workspace === undefined || !BATON_FILE.test(file)) return undefined;
      const dir = join(workspace, ".yun", "handoffs");
      if (!existsSync(dir) || !readdirSync(dir).includes(file)) return undefined;
      return readFileSync(join(dir, file), "utf8");
    },
  };
  return service;
}
