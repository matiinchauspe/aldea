import type { Board, BoardSession, Policy } from "./board";
import type { SessionStateFacts } from "./sessionstate";
import type { Sheet } from "./sheet";

/** Tile coordinates on the ground plane; the skin decides how a tile is drawn. */
export interface Plot {
  x: number;
  y: number;
}

export type Tier = "cabin" | "house" | "hall";

export interface Workshop {
  /** The workshop sheet's table name when it has one, else Tenaza's project string: the stable identity. */
  project: string;
  name: string;
  plot: Plot;
  inForge: boolean;
  tier: Tier;
  color?: string;
  building?: string;
}

export interface Apprentice {
  id: string;
  /** The workshop's `project` for `place: "workshop"`; Tenaza's own string in the Outskirts and the Town Square. */
  project: string;
  place: "workshop" | "outskirts" | "square";
  ticket?: string;
  nameplate: string;
  role?: string;
  parentId?: string;
  facts: SessionStateFacts;
  contextTokens?: number;
}

export interface Village {
  workshops: Workshop[];
  apprentices: Apprentice[];
  outskirts: Plot;
  policy?: Policy;
}

/** Where each project stands, kept between runs: a new project never moves an existing one. */
export type SlotBook = Record<string, Slot>;
export interface Slot {
  zone: "forge" | "ring";
  index: number;
}

export interface Sources {
  sheet: Sheet;
  slots: SlotBook;
  /** Commit counts by `owner/name`. */
  commits: Record<string, number>;
  /** Projects whose sessions run outside any git repo. */
  outside: ReadonlySet<string>;
  /** Apprentices aldea started that Tenaza may not have a label for yet. */
  spawns?: readonly Spawn[];
}

/** One "+ Create apprentice" press, remembered until it expires. */
export interface Spawn {
  /** Where the window opened: an unlabelled session reports this as its project. */
  dir: string;
  project: string;
  ticket: string;
  /** Every live session when the window opened, so only a newcomer can be the one it started. */
  before: readonly string[];
}

export const NO_SOURCES: Sources = { sheet: new Map(), slots: {}, commits: {}, outside: new Set(), spawns: [] };

/** Radius of the first ring, in tiles: clear of the Town Square, which spans about 5. */
const FIRST_RING = 9;
const RING_STEP = 7;
const PLOT_SPACING = 7.5;

const FORGE_COLUMNS = 4;
const FORGE_CAPACITY = 8;
const FORGE = { x0: -13, x1: 13, y0: -16.5, y1: -3.5 };

const HOUSE_COMMITS = 200;
const HALL_COMMITS = 1000;

/** An unlabelled session reports its git root path; the workshop reads as the folder name. */
export function projectName(project: string): string {
  const parts = project.split("/").filter(Boolean);
  return parts.at(-1) ?? project;
}

export function tierFor(commits: number | undefined): Tier {
  if (commits === undefined || commits < HOUSE_COMMITS) return "cabin";
  return commits < HALL_COMMITS ? "house" : "hall";
}

export function forgePlot(index: number): Plot {
  return { x: -7.5 + (index % FORGE_COLUMNS) * 5, y: -11.5 + Math.floor(index / FORGE_COLUMNS) * 4 };
}

function* ringSlots(): Generator<{ plot: Plot; ring: number }> {
  for (let ring = 0; ; ring++) {
    const radius = FIRST_RING + ring * RING_STEP;
    const capacity = Math.max(6, Math.floor((2 * Math.PI * radius) / PLOT_SPACING));
    for (let i = 0; i < capacity; i++) {
      const angle = (i / capacity) * 2 * Math.PI - Math.PI / 2 + (ring % 2) * (Math.PI / capacity);
      const plot = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
      const inForge = plot.x > FORGE.x0 && plot.x < FORGE.x1 && plot.y > FORGE.y0 && plot.y < FORGE.y1;
      if (!inForge) yield { plot, ring };
    }
  }
}

function ringSlot(index: number): { plot: Plot; ring: number } {
  let n = 0;
  for (const slot of ringSlots()) if (n++ === index) return slot;
  throw new Error("unreachable: the ring generator never ends");
}

export function ringPlot(index: number): Plot {
  return ringSlot(index).plot;
}

export function slotPlot(slot: Slot): Plot {
  return slot.zone === "forge" ? forgePlot(slot.index) : ringPlot(slot.index);
}

/** In name order so board order never matters. */
export function assignSlots(book: SlotBook, wanted: { project: string; forge: boolean }[]): SlotBook {
  const next: SlotBook = { ...book };
  const taken = { forge: new Set<number>(), ring: new Set<number>() };
  for (const slot of Object.values(next)) taken[slot.zone].add(slot.index);
  const lowestFree = (zone: Slot["zone"]) => {
    let index = 0;
    while (taken[zone].has(index)) index++;
    return index;
  };
  for (const { project, forge } of [...wanted].sort((a, b) => (a.project < b.project ? -1 : 1))) {
    if (Object.hasOwn(next, project)) continue;
    const forgeIndex = lowestFree("forge");
    const zone = forge && forgeIndex < FORGE_CAPACITY ? "forge" : "ring";
    const index = zone === "forge" ? forgeIndex : lowestFree("ring");
    next[project] = { zone, index };
    taken[zone].add(index);
  }
  return next;
}

/** Beyond the outermost ring in use, so growth pushes the Outskirts out rather than into a plot. */
function outskirtsPlot(slots: SlotBook): Plot {
  let outer = 0;
  for (const slot of Object.values(slots)) if (slot.zone === "ring") outer = Math.max(outer, ringSlot(slot.index).ring);
  const radius = FIRST_RING + outer * RING_STEP + 12;
  const angle = (3 * Math.PI) / 4;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

export function sheetKey(project: string, sheet: Sheet): string | undefined {
  if (sheet.has(project)) return project;
  const folder = projectName(project);
  return sheet.has(folder) ? folder : undefined;
}

export function waitingSpawns(live: BoardSession[], spawns: readonly Spawn[]): Spawn[] {
  const arrived = new Set<string>();
  const waiting: Spawn[] = [];
  for (const spawn of spawns) {
    const before = new Set(spawn.before);
    const labelled = live.find(
      (s) => !before.has(s.id) && !arrived.has(s.id) && s.project === spawn.project && s.ticket === spawn.ticket,
    );
    if (labelled) arrived.add(labelled.id);
    else waiting.push(spawn);
  }
  return waiting;
}

/**
 * Tenaza's board does not say which tmux window a session runs in, so a session that has not labelled
 * itself is matched to a spawn by directory and by being new. More newcomers than waiting spawns means
 * one of them is someone else's, and none of them is held: a guess would leave a stranger in the Square.
 */
export function heldSessions(live: BoardSession[], spawns: readonly Spawn[]): Set<string> {
  const waiting = waitingSpawns(live, spawns);
  const held = new Set<string>();
  for (const dir of new Set(waiting.map((spawn) => spawn.dir))) {
    const here = waiting.filter((spawn) => spawn.dir === dir);
    const known = new Set(here[0]!.before);
    for (const spawn of here) for (const id of [...known]) if (!spawn.before.includes(id)) known.delete(id);
    const newcomers = live.filter((s) => s.project === dir && s.ticket === undefined && !known.has(s.id));
    if (newcomers.length <= here.length) for (const s of newcomers) held.add(s.id);
  }
  return held;
}

/** Sorted so the same inputs always yield the same village: a reload keeps every plot where it was. */
export function buildVillage(board: Board, sources: Sources = NO_SOURCES): Village {
  const { sheet } = sources;
  const live = board.sessions.filter((session) => session.endedAt === undefined);

  const held = heldSessions(live, sources.spawns ?? []);
  const home = new Map<string, { key: string; outskirts: boolean }>();
  for (const session of live) {
    if (held.has(session.id)) continue;
    const key = sheetKey(session.project, sheet);
    if (key !== undefined) home.set(session.project, { key, outskirts: false });
    else if (sources.outside.has(session.project)) home.set(session.project, { key: session.project, outskirts: true });
    else home.set(session.project, { key: session.project, outskirts: false });
  }

  const keys = new Set<string>(sheet.keys());
  for (const { key, outskirts } of home.values()) if (!outskirts) keys.add(key);
  const slots = assignSlots(
    sources.slots,
    [...keys].map((project) => ({ project, forge: sheet.get(project)?.forge ?? false })),
  );

  const workshops: Workshop[] = [...keys].sort().map((project) => {
    const entry = sheet.get(project);
    const slot = slots[project]!;
    const commits = entry?.repo === undefined ? undefined : sources.commits[entry.repo];
    return {
      project,
      name: sheet.has(project) ? project : projectName(project),
      plot: slotPlot(slot),
      inForge: slot.zone === "forge",
      tier: tierFor(commits),
      color: entry?.color,
      building: entry?.building,
    };
  });

  const apprentices: Apprentice[] = live.map((session) => {
    const common = {
      id: session.id,
      role: session.role,
      parentId: session.parentId,
      facts: {
        ended: session.endedAt !== undefined,
        waitingForHuman: session.turnWait !== undefined || session.nativeWait !== undefined,
        lastEventTs: session.lastEventTs,
      },
      contextTokens: session.contextTokens,
    };
    if (held.has(session.id)) {
      return { ...common, project: session.project, place: "square" as const, nameplate: projectName(session.project) };
    }
    const { key, outskirts } = home.get(session.project)!;
    const name = outskirts ? projectName(session.project) : sheet.has(key) ? key : projectName(key);
    return {
      ...common,
      project: key,
      place: outskirts ? ("outskirts" as const) : ("workshop" as const),
      ticket: session.ticket,
      nameplate: session.ticket ? `${session.ticket} · ${name}` : name,
    };
  });
  apprentices.sort((a, b) => a.id.localeCompare(b.id));

  return { workshops, apprentices, outskirts: outskirtsPlot(slots), policy: board.policy };
}
