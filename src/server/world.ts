import { existsSync, mkdirSync, readFileSync, watch, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Board } from "../model/board";
import { parseSheet, type Sheet, type SheetError } from "../model/sheet";
import { assignSlots, buildVillage, type SlotBook, type Sources, type Village } from "../model/village";
import type { CommitCounter } from "./github";

export type VillageMessage =
  | { status: "up"; village: Village; sheetError?: SheetError }
  | { status: "down" };

export interface WorldOptions {
  /** Holds `talleres.toml` and the remembered plots (`ALDEA_HOME`). Without it the world has no sheet and remembers nothing. */
  home?: string;
  commitCount?: CommitCounter;
  pollMs?: number;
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
      if ((slot.zone === "forge" || slot.zone === "ring") && Number.isInteger(slot.index)) {
        book[project] = { zone: slot.zone, index: slot.index as number };
      }
    }
    return book;
  } catch {
    return {};
  }
}

export function createWorld(options: WorldOptions) {
  const { home, commitCount, onChange } = options;
  const slotsFile = home === undefined ? undefined : join(home, "plots.json");
  let slots: SlotBook = slotsFile === undefined ? {} : readSlots(slotsFile);
  const commits: Record<string, number> = {};
  let board: Board | undefined;
  let sheet: Sheet = new Map();
  let sheetError: SheetError | undefined;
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
    const sources: Sources = { sheet, slots, commits, outside };
    const village = buildVillage(board, sources);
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

  async function refreshCommits() {
    if (!commitCount) return;
    const repos = new Set([...sheet.values()].flatMap((entry) => (entry.repo ? [entry.repo] : [])));
    let changed = false;
    await Promise.all(
      [...repos].map(async (repo) => {
        const count = await commitCount(repo);
        // A failed call keeps the last known count: a gh hiccup must not shrink a Hall to a Cabin.
        if (count !== undefined && commits[repo] !== count) {
          commits[repo] = count;
          changed = true;
        }
      }),
    );
    if (changed) rebuild();
  }

  const poll = setInterval(() => {
    rebuild();
    void refreshCommits();
  }, options.pollMs ?? 60_000);

  let watcher: ReturnType<typeof watch> | undefined;
  if (home !== undefined) {
    try {
      watcher = watch(home, (_event, file) => {
        if (file === "talleres.toml") {
          rebuild();
          void refreshCommits();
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
      if (first) void refreshCommits();
    },
    /** Without this the poll republishes a village from a board Tenaza has stopped serving. */
    setDown() {
      board = undefined;
      latest = undefined;
    },
    /** Undefined while Tenaza is down, so the workshop route answers 503. */
    snapshot: () => latest,
    stop() {
      clearInterval(poll);
      watcher?.close();
    },
  };
}
