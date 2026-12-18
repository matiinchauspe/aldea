import type { Board, BoardSession, Policy, TmuxPane } from "./board";
import { activityOf, type Activity } from "./activity";
import { assignWork, type SpotBook, type Work } from "./gathering";
import { doorOf, FORGE_DOOR, SITES_OF } from "./pockets";
import { outskirtsAt, scatterPlot, scatterSlot, seedOf, type Plot } from "./scatter";
import type { SessionStateFacts } from "./sessionstate";
import type { Sheet } from "./sheet";
import { recordCall, type TradeBook } from "./trade";

export type Tier = "cabin" | "house" | "hall";

export interface Workshop {
  /** The workshop sheet's table name when it has one, else Tenaza's project string: the stable identity. */
  project: string;
  name: string;
  plot: Plot;
  inForge: boolean;
  tier: Tier;
  /** Undefined when the sheet names no repo, or the count has not come in yet. */
  commits?: number;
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
  /** Where the session runs; `project` may be a workshop's name instead. */
  dir?: string;
  tmux?: TmuxPane;
  role?: string;
  parentId?: string;
  facts: SessionStateFacts;
  contextTokens?: number;
  startedAt?: string;
  /** The earlier of Tenaza's two waits, which is how long the human has been owed an answer. */
  waitingSince?: string;
  doing?: string;
  /** The current tool's activity, which the tooltip shows; where it works follows `trade`. */
  activity?: Activity;
  trade?: Activity;
  work?: Work;
  /** Aldea opened its window from this workshop, so it first walks out of the door rather than in from the gate. */
  trained?: true;
}

export interface Village {
  workshops: Workshop[];
  apprentices: Apprentice[];
  outskirts: Plot;
  policy?: Policy;
  /** Bands of the scatter in use, at least one: the resource sites lie one band beyond them. */
  world: number;
}

/** Where each project stands, kept between runs: a new project never moves an existing one. */
export type SlotBook = Record<string, Slot>;
export interface Slot {
  zone: "forge" | "scatter";
  index: number;
}

export interface Sources {
  sheet: Sheet;
  slots: SlotBook;
  /** Commit counts by `owner/name`. */
  commits: Record<string, number>;
  /** Each workshop's resolved GitHub repo, which the sheet's `repo` alone misses where `origin` is deduced. */
  repos?: Record<string, string>;
  outside: ReadonlySet<string>;
  spawns?: readonly Spawn[];
  /** A tool the mapping does not name leaves the apprentice doing what it last showed. */
  activities?: Readonly<Record<string, Activity>>;
  spots?: Readonly<SpotBook>;
  trades?: Readonly<TradeBook>;
}

export interface Spawn {
  /** Where the window opened: an unlabelled session reports this as its project. */
  dir: string;
  project: string;
  ticket?: string;
  /** Every live session when the window opened, so only a newcomer can be the one it started. */
  before: readonly string[];
}

export const NO_SOURCES: Sources = { sheet: new Map(), slots: {}, commits: {}, outside: new Set(), spawns: [] };

const FORGE_CAPACITY = 8;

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
  return { x: -7.7, y: -4.8 + index * 1.35 };
}

export { scatterPlot, type Plot };

/**
 * The call history behind each trade, kept off the Village itself: the village is streamed to every
 * page, and the history would weigh more than the rest of it.
 */
const tradeBooks = new WeakMap<Village, TradeBook>();

export function rememberGathering(village: Village): Pick<Sources, "activities" | "spots" | "trades"> {
  const activities: Record<string, Activity> = {};
  const spots: SpotBook = {};
  for (const a of village.apprentices) {
    if (a.activity) activities[a.id] = a.activity;
    if (a.work) spots[a.id] = { site: a.work.site, n: a.work.n, ...(a.work.drop ? { drop: a.work.drop } : {}) };
  }
  return { activities, spots, trades: tradeBooks.get(village) ?? {} };
}

export function slotPlot(slot: Slot): Plot {
  return slot.zone === "forge" ? forgePlot(slot.index) : scatterPlot(slot.index);
}

/** Choosing among a few free plots by name scatters the village instead of filling it in index order. */
const CHOICE = 3;

/** In name order so board order never matters. */
export function assignSlots(book: SlotBook, wanted: { project: string; forge: boolean }[]): SlotBook {
  const next: SlotBook = { ...book };
  const taken = { forge: new Set<number>(), scatter: new Set<number>() };
  for (const slot of Object.values(next)) taken[slot.zone].add(slot.index);
  const lowestFree = (zone: Slot["zone"], count: number) => {
    const free: number[] = [];
    for (let index = 0; free.length < count; index++) if (!taken[zone].has(index)) free.push(index);
    return free;
  };
  for (const { project, forge } of [...wanted].sort((a, b) => (a.project < b.project ? -1 : 1))) {
    if (Object.hasOwn(next, project)) continue;
    const forgeIndex = lowestFree("forge", 1)[0]!;
    const zone = forge && forgeIndex < FORGE_CAPACITY ? "forge" : "scatter";
    const choices = lowestFree(zone, zone === "forge" ? 1 : CHOICE);
    const index = choices[seedOf(project) % choices.length]!;
    next[project] = { zone, index };
    taken[zone].add(index);
  }
  return next;
}

export function sheetKey(project: string, sheet: Sheet): string | undefined {
  if (sheet.has(project)) return project;
  const folder = projectName(project);
  return sheet.has(folder) ? folder : undefined;
}

function matchSpawns(live: BoardSession[], spawns: readonly Spawn[]): { waiting: Spawn[]; arrived: Set<string> } {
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
  return { waiting, arrived };
}

export function waitingSpawns(live: BoardSession[], spawns: readonly Spawn[]): Spawn[] {
  return matchSpawns(live, spawns).waiting;
}

/** A window still waiting for its session counts, or two quick trainings would both take the same ticket. */
export function ticketsHeld(live: BoardSession[], spawns: readonly Spawn[]): Set<string> {
  const held = new Set(live.flatMap((s) => (s.ticket === undefined ? [] : [s.ticket])));
  for (const spawn of waitingSpawns(live, spawns)) if (spawn.ticket !== undefined) held.add(spawn.ticket);
  return held;
}

/**
 * Tenaza's board does not say which tmux window a session runs in, so a session that has not labelled
 * itself is matched to a spawn by directory and by being new. More newcomers than waiting spawns means
 * one of them is someone else's, and none of them is held: a guess would leave a stranger in a workshop.
 * A held session waits at the workshop its windows share; windows from different workshops leave it in the Square.
 */
export function heldSessions(live: BoardSession[], spawns: readonly Spawn[]): Map<string, string | undefined> {
  const waiting = waitingSpawns(live, spawns);
  const held = new Map<string, string | undefined>();
  for (const dir of new Set(waiting.map((spawn) => spawn.dir))) {
    const here = waiting.filter((spawn) => spawn.dir === dir);
    const known = new Set(here[0]!.before);
    for (const spawn of here) for (const id of [...known]) if (!spawn.before.includes(id)) known.delete(id);
    const projects = new Set(here.map((spawn) => spawn.project));
    const workshop = projects.size === 1 ? here[0]!.project : undefined;
    const newcomers = live.filter((s) => s.project === dir && s.ticket === undefined && !known.has(s.id));
    if (newcomers.length <= here.length) for (const s of newcomers) held.set(s.id, workshop);
  }
  return held;
}

/** A signal from an earlier tool call still sits on the board, so it counts only while it is the last tool's. */
function lastCommand(session: BoardSession): string | undefined {
  const signal = session.lastSignal;
  return signal?.kind === "shell" && signal.tool === session.lastTool?.name ? signal.command : undefined;
}

function sessionActivity(session: BoardSession): Activity | undefined {
  if (!session.lastTool) return undefined;
  return activityOf(session.lastTool.name, lastCommand(session));
}

function waitingSince(session: BoardSession): string | undefined {
  const sinces = [session.turnWait?.since, session.nativeWait?.since].filter((s): s is string => s !== undefined);
  return sinces.sort()[0];
}

/** Sorted so the same inputs always yield the same village: a reload keeps every plot where it was. */
export function buildVillage(board: Board, sources: Sources = NO_SOURCES): Village {
  const { sheet } = sources;
  const live = board.sessions.filter((session) => session.endedAt === undefined);

  const held = heldSessions(live, sources.spawns ?? []);
  const { arrived } = matchSpawns(live, sources.spawns ?? []);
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
    const repo = sources.repos?.[project] ?? entry?.repo;
    const commits = repo === undefined ? undefined : sources.commits[repo];
    return {
      project,
      name: sheet.has(project) ? project : projectName(project),
      plot: slotPlot(slot),
      inForge: slot.zone === "forge",
      tier: tierFor(commits),
      ...(commits !== undefined && { commits }),
      color: entry?.color,
      building: entry?.building,
    };
  });

  const trades: TradeBook = {};
  for (const session of live) {
    const memory = recordCall(sources.trades?.[session.id], sessionActivity(session), session.lastTool?.ts);
    if (memory) trades[session.id] = memory;
  }

  const apprentices: Apprentice[] = live.map((session) => {
    const common = {
      id: session.id,
      dir: session.project,
      role: session.role,
      parentId: session.parentId,
      tmux: session.tmux,
      facts: {
        ended: session.endedAt !== undefined,
        waitingForHuman: session.turnWait !== undefined || session.nativeWait !== undefined,
        lastEventTs: session.lastEventTs,
      },
      contextTokens: session.contextTokens,
      startedAt: session.startedAt,
      waitingSince: waitingSince(session),
      doing: lastCommand(session) ?? session.lastTool?.name,
      activity: sessionActivity(session) ?? sources.activities?.[session.id],
      trade: trades[session.id]?.trade,
    };
    if (held.has(session.id)) {
      const workshop = held.get(session.id);
      if (workshop !== undefined && keys.has(workshop)) {
        const name = sheet.has(workshop) ? workshop : projectName(workshop);
        return { ...common, project: workshop, place: "workshop" as const, nameplate: name, trained: true as const };
      }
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
      ...(arrived.has(session.id) && { trained: true as const }),
    };
  });
  apprentices.sort((a, b) => a.id.localeCompare(b.id));

  const world = Math.max(1, 1 + Math.max(-1, ...Object.values(slots).filter((slot) => slot.zone === "scatter").map((slot) => scatterSlot(slot.index).band)));
  const byProject = new Map(workshops.map((w) => [w.project, w] as const));
  const outskirts = outskirtsAt(world);
  const work = assignWork(
    apprentices.flatMap((a) => {
      if (!a.trade) return [];
      if (a.place === "outskirts") return SITES_OF[a.trade] ? [{ id: a.id, project: a.project, activity: a.trade, door: outskirts }] : [];
      const workshop = a.place === "workshop" ? byProject.get(a.project) : undefined;
      if (!workshop) return [];
      return [{ id: a.id, project: a.project, activity: a.trade, door: workshop.inForge ? FORGE_DOOR : doorOf(workshop.plot) }];
    }),
    sources.spots ?? {},
    world,
  );
  for (const a of apprentices) {
    const w = work.get(a.id);
    if (w) a.work = w;
  }

  const village: Village = { workshops, apprentices, outskirts, policy: board.policy, world };
  tradeBooks.set(village, trades);
  return village;
}
