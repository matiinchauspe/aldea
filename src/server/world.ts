import { existsSync, mkdirSync, readFileSync, watch, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Board } from "../model/board";
import { parseSheet, type Sheet, type SheetError } from "../model/sheet";
import { assignSlots, buildVillage, rememberGathering, ticketsHeld, type SlotBook, type Sources, type Spawn, type Village } from "../model/village";
import type { CommitCounter } from "./github";
import type { Snapshot } from "./workshop";

export type VillageMessage =
  | { status: "up"; village: Village; sheetError?: SheetError }
  | { status: "down" };

/** Without a bound, a claude that failed before labelling would hold its session in the Square for good. */
const SPAWN_TTL_MS = 10 * 60_000;

export interface WorldOptions {
  /** Holds `talleres.toml` and the remembered plots (`ALDEA_HOME`). Without it the world has no sheet and remembers nothing. */
  home?: string;
  commitCount?: CommitCounter;
  /** A count grows slowly, and each costs a GraphQL call per repo. */
  commitTtlMs?: number;
  /**
   * The repo the workshop's issues and PRs read, so the buildings are sized by the same one.
   * Throws on a failure rather than answering undefined.
   */
  resolveRepo?(snapshot: Snapshot, project: string): Promise<string | undefined>;
  pollMs?: number;
  now?: () => number;
  onChange(message: VillageMessage): void;
}

/** Tenaza's bucket for a session with no label and no known directory. */
const NO_PROJECT = "(sin proyecto)";

/** A path project that is not a git root is a session outside any repo; a label is taken as a project. */
function outsideRepo(project: string): boolean {
  if (project === NO_PROJECT) return true;
  return project.startsWith("/") && !existsSync(join(project, ".git"));
}

function readSlots(file: string): SlotBook {
  try {
    const raw = JSON.parse(readFileSync(file, "utf8")) as Record<string, { zone?: unknown; index?: unknown }>;
    const book: SlotBook = {};
    for (const [project, slot] of Object.entries(raw)) {
      // A plots.json from before the scatter says "ring"; its indexes simply read onto the scatter.
      if ((slot.zone === "forge" || slot.zone === "scatter" || slot.zone === "ring") && Number.isInteger(slot.index)) {
        book[project] = { zone: slot.zone === "forge" ? "forge" : "scatter", index: slot.index as number };
      }
    }
    return book;
  } catch {
    return {};
  }
}

export function createWorld(options: WorldOptions) {
  const { home, commitCount, resolveRepo, onChange } = options;
  const slotsFile = home === undefined ? undefined : join(home, "plots.json");
  let slots: SlotBook = slotsFile === undefined ? {} : readSlots(slotsFile);
  const commits: Record<string, number> = {};
  let repos: Record<string, string> = {};
  let board: Board | undefined;
  let sheet: Sheet = new Map();
  let sheetError: SheetError | undefined;
  const now = options.now ?? Date.now;
  let spawns: { spawn: Spawn; at: number }[] = [];
  let gathering: Pick<Sources, "activities" | "spots" | "trades"> = {};
  let latest: { village: Village; board: Board; sheet: Sheet } | undefined;

  function loadSheet() {
    if (home === undefined) return;
    let text: string;
    try {
      text = readFileSync(join(home, "talleres.toml"), "utf8");
    } catch (error) {
      sheet = new Map();
      const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
      sheetError = missing ? undefined : { message: `could not read talleres.toml: ${(error as Error).message}` };
      return;
    }
    const parsed = parseSheet(text);
    // A broken sheet falls back to generic houses so the reported error is never hidden behind an out-of-date layout.
    sheet = parsed.ok ? parsed.sheet : new Map();
    sheetError = parsed.ok ? undefined : parsed.error;
  }

  function rebuild() {
    if (board === undefined) return;
    loadSheet();
    const outside = new Set(board.sessions.map((s) => s.project).filter(outsideRepo));
    const live = board.sessions.filter((session) => session.endedAt === undefined);
    // An answered spawn stays until it expires: dropping it would let a duplicate for the same ticket claim its session.
    spawns = spawns.filter(({ at }) => now() - at < SPAWN_TTL_MS);
    const sources: Sources = { sheet, slots, commits, repos, outside, spawns: spawns.map(({ spawn }) => spawn), ...gathering };
    const village = buildVillage(board, sources);
    gathering = rememberGathering(village);
    const wanted = village.workshops.map((w) => ({ project: w.project, forge: sheet.get(w.project)?.forge ?? false }));
    const next = assignSlots(slots, wanted);
    if (Object.keys(next).length !== Object.keys(slots).length) {
      slots = next;
      if (slotsFile !== undefined && home !== undefined) {
        try {
          mkdirSync(home, { recursive: true });
          writeFileSync(slotsFile, JSON.stringify(slots, null, 2));
        } catch {
          // Plots still hold for this run; only the next run's reload loses them.
        }
      }
    }
    latest = { village, board, sheet };
    onChange({ status: "up", village, ...(sheetError ? { sheetError } : {}) });
  }

  const commitTtl = options.commitTtlMs ?? 15 * 60_000;
  const countedAt: Record<string, number> = {};

  async function refreshCommits() {
    if (!commitCount) return;
    const current = latest;
    let changed = false;
    // Skipped while Tenaza is down: an empty answer would turn every Hall back into a Cabin.
    if (current && resolveRepo) {
      const resolved: Record<string, string> = {};
      await Promise.all(
        current.village.workshops.map(async ({ project }) => {
          let repo: string | undefined;
          try {
            repo = await resolveRepo(current, project);
          } catch {
            repo = repos[project];
          }
          if (repo !== undefined) resolved[project] = repo;
        }),
      );
      const key = (record: Record<string, string>) => JSON.stringify(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
      changed = key(resolved) !== key(repos);
      repos = resolved;
    }
    const wanted = [...new Set([...Object.values(repos), ...[...sheet.values()].flatMap((entry) => (entry.repo ? [entry.repo] : []))])];
    const due = wanted.filter((repo) => countedAt[repo] === undefined || now() - countedAt[repo] >= commitTtl);
    await Promise.all(
      due.map(async (repo) => {
        const count = await commitCount(repo);
        // A failed call keeps the last known count, so a gh hiccup never shrinks a Hall, and is retried on the next poll.
        if (count === undefined) return;
        countedAt[repo] = now();
        if (commits[repo] !== count) {
          commits[repo] = count;
          changed = true;
        }
      }),
    );
    if (changed) rebuild();
  }

  let recounting: Promise<void> | undefined;
  let followUp: Promise<void> | undefined;
  /**
   * One recount at a time, so a slow gh never stacks them; one asked for meanwhile runs once after it,
   * since what prompted it (a `talleres.toml` edit) may postdate what the running one read.
   */
  function recount(): Promise<void> {
    if (recounting === undefined) {
      recounting = refreshCommits().finally(() => (recounting = undefined));
      return recounting;
    }
    followUp ??= recounting
      .catch(() => {})
      .then(() => {
        followUp = undefined;
        return recount();
      });
    return followUp;
  }

  const poll = setInterval(() => {
    rebuild();
    void recount();
  }, options.pollMs ?? 60_000);

  let watcher: ReturnType<typeof watch> | undefined;
  if (home !== undefined) {
    try {
      watcher = watch(home, (_event, file) => {
        if (file === "talleres.toml") {
          rebuild();
          void recount();
        }
      });
    } catch {
      // No directory yet: the poll still picks the sheet up once it exists.
    }
  }

  return {
    setBoard(next: Board) {
      const first = board === undefined;
      board = next;
      rebuild();
      if (first) void recount();
    },
    liveIds: () => (board?.sessions ?? []).filter((s) => s.endedAt === undefined).map((s) => s.id),
    ticketsHeld: () =>
      ticketsHeld(
        (board?.sessions ?? []).filter((s) => s.endedAt === undefined),
        spawns.filter(({ at }) => now() - at < SPAWN_TTL_MS).map(({ spawn }) => spawn),
      ),
    addSpawn(spawn: Spawn) {
      spawns.push({ spawn, at: now() });
      rebuild();
    },
    /** Without this the poll republishes a village from a board Tenaza has stopped serving. */
    setDown() {
      board = undefined;
      latest = undefined;
    },
    recount,
    /** Undefined while Tenaza is down, so the workshop route answers 503. */
    snapshot: () => latest,
    stop() {
      clearInterval(poll);
      watcher?.close();
    },
  };
}
