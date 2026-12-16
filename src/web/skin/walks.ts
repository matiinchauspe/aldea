import type { Apprentice } from "../../model/village";
import { hash } from "./colors";
import { iso } from "./iso";
import { FOUNTAIN_REACH } from "./plaza";
import { directionOf, type Dir, type Trip } from "./pose";

export interface Spot {
  x: number;
  y: number;
}

export const WALK_SPEED = 3.5;
const MIN_WALK_MS = 600;

export interface Walk {
  apprentice: Apprentice;
  color: string;
  path: Spot[];
  start: number;
  duration: number;
  leaving: boolean;
  dest: string;
  trip?: Trip;
  /** `at` is path length from the start. */
  pause?: { at: number; ms: number };
}

export const PLAZA_WAIT_MS = 2600;

function lengthOf(path: Spot[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y);
  return total;
}

function walkTo(path: Spot[], now: number): Pick<Walk, "path" | "start" | "duration"> {
  return { path, start: now, duration: Math.max(MIN_WALK_MS, (lengthOf(path) / WALK_SPEED) * 1000) };
}

/** What a track needs to place a body on it: a carry leg has no apprentice or destination. */
export type Track = Pick<Walk, "path" | "start" | "duration" | "pause">;

export function walkAt(walk: Track, now: number): { at: Spot; done: boolean; paused: boolean } {
  const { path, pause } = walk;
  const total = lengthOf(path);
  let elapsed = Math.max(0, now - walk.start);
  let paused = false;
  if (pause && total > 0) {
    const reach = (pause.at / total) * walk.duration;
    if (elapsed >= reach + pause.ms) elapsed -= pause.ms;
    else if (elapsed >= reach) {
      elapsed = reach;
      paused = true;
    }
  }
  const k = Math.min(1, elapsed / walk.duration);
  const done = k >= 1 && !paused;
  let left = k * total;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const leg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= leg && leg > 0) return { at: { x: a.x + ((b.x - a.x) * left) / leg, y: a.y + ((b.y - a.y) * left) / leg }, done, paused };
    left -= leg;
  }
  return { at: path[path.length - 1]!, done, paused };
}

/** Around the fountain, by the id, so a crowd of arrivals does not stack on one stone. */
export function plazaSpot(id: string, square: Spot): Spot {
  const h = hash(id);
  const angle = ((h % 3600) / 3600) * 2 * Math.PI;
  const r = 1.5 + ((h >>> 12) % 3) * 0.3;
  return { x: square.x + Math.cos(angle) * r, y: square.y + Math.sin(angle) * r };
}

const FOUNTAIN_CLEAR = FOUNTAIN_REACH + 0.3;

/** The road graph meets at the fountain's centre, so a walk through the Square bends round the basin instead. */
export function skirtFountain(path: readonly Spot[], square: Spot): Spot[] {
  const off = path.filter((p, i) => i === 0 || i === path.length - 1 || Math.hypot(p.x - square.x, p.y - square.y) >= FOUNTAIN_CLEAR);
  const out: Spot[] = [off[0]!];
  for (let i = 1; i < off.length; i++) {
    const a = off[i - 1]!;
    const b = off[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((square.x - a.x) * dx + (square.y - a.y) * dy) / len));
    if (Math.hypot(a.x + dx * t - square.x, a.y + dy * t - square.y) < FOUNTAIN_CLEAR) {
      const from = Math.atan2(a.y - square.y, a.x - square.x);
      let turn = Math.atan2(b.y - square.y, b.x - square.x) - from;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      const steps = Math.max(1, Math.ceil(Math.abs(turn) / 0.5));
      const r = FOUNTAIN_CLEAR + 0.2;
      for (let k = 1; k < steps; k++) {
        const angle = from + (turn * k) / steps;
        out.push({ x: square.x + Math.cos(angle) * r, y: square.y + Math.sin(angle) * r });
      }
    }
    out.push(b);
  }
  return out;
}

function arrival(id: string, gate: Spot, square: Spot, to: Spot, route: Route): Pick<Walk, "path" | "pause"> {
  const stop = plazaSpot(id, square);
  const into = skirtFountain(route(gate, stop), square);
  const on = skirtFountain(route(stop, to), square);
  return { path: [...into, ...on.slice(1)], pause: { at: lengthOf(into), ms: PLAZA_WAIT_MS } };
}

export interface Seen {
  apprentice: Apprentice;
  color: string;
  at: Spot;
  /** Keeps a spot that merely shifted from counting as a trip: only a change of destination walks. */
  dest: string;
  /** A newcomer with a door was trained there, so it steps out of it instead of arriving through the gate. */
  door?: Spot;
}

export interface WalkState {
  /** The last village's apprentices; undefined until the first village, which must not make everyone walk in. */
  seen: Map<string, Seen> | undefined;
  walks: Map<string, Walk>;
}

/** A neighbour leaving shifts a standing spot a little, which is no walk; changing place, workshop or destination is. */
function moved(was: Seen, now: Seen): boolean {
  return was.apprentice.place !== now.apprentice.place || was.apprentice.project !== now.apprentice.project || was.dest !== now.dest;
}

export type Route = (from: Spot, to: Spot) => Spot[];

export const STAND = "stand";
export const HOLD = "hold";
export const REST = "rest";

/**
 * A load rides the way back from a gathering site, and planks ride the way out to a scaffold. The
 * trip is only loaded on the way back if the apprentice got there: one turned round mid-walk has
 * nothing yet.
 */
function tripOf(was: Seen, now: Seen, arrived: boolean): Trip | undefined {
  if (now.dest === REST) return undefined;
  if (now.dest !== STAND) {
    const activity = now.apprentice.work?.activity;
    return activity && { activity, loaded: activity === "edit" };
  }
  const activity = was.apprentice.work?.activity;
  if (was.dest === STAND || !activity) return undefined;
  return { activity, loaded: arrived && activity !== "edit" };
}

/** An ended session leaves the board, so its absence is what makes the apprentice walk out. */
export function advanceWalks(state: WalkState, next: Map<string, Seen>, square: Spot, gate: Spot, now: number, route: Route): WalkState {
  const walks = new Map(state.walks);
  if (state.seen !== undefined) {
    const here = (id: string, was: Seen) => {
      const walk = walks.get(id);
      return walk && !walk.leaving ? walkAt(walk, now).at : was.at;
    };
    for (const [id, was] of state.seen) {
      if (!next.has(id)) walks.set(id, { ...was, ...walkTo(skirtFountain(route(here(id, was), gate), square), now), leaving: true });
    }
    for (const [id, entry] of next) {
      const walk = walks.get(id);
      const was = state.seen.get(id);
      if (!was && entry.door) walks.set(id, { ...entry, ...walkTo(route(entry.door, entry.at), now), leaving: false });
      else if (!was) {
        const { path, pause } = arrival(id, gate, square, entry.at, route);
        walks.set(id, { ...entry, ...walkTo(path, now), pause, leaving: false });
      }
      else if (moved(was, entry)) {
        const from = here(id, was);
        // A wait must show on its first frame, and a walk would hold back the raised hand.
        if (entry.dest === HOLD || Math.hypot(entry.at.x - from.x, entry.at.y - from.y) < 1e-3) walks.delete(id);
        else {
          const arrived = !walk || walk.leaving || walkAt(walk, now).done;
          walks.set(id, { ...entry, ...walkTo(route(from, entry.at), now), leaving: false, trip: tripOf(was, entry, arrived) });
        }
      }
      else if (walk) walks.set(id, { ...walk, path: [...walk.path.slice(0, -1), entry.at] });
    }
  }
  return { seen: next, walks };
}

export function pruneWalks(walks: Map<string, Walk>, now: number): Map<string, Walk> {
  return new Map([...walks].filter(([, walk]) => !walkAt(walk, now).done));
}

const LOOK_AHEAD_MS = 150;

export function walkHeading(walk: Track, now: number): Dir {
  const here = walkAt(walk, now).at;
  const ahead = walkAt(walk, now + LOOK_AHEAD_MS).at;
  let dx = ahead.x - here.x;
  let dy = ahead.y - here.y;
  if (Math.hypot(dx, dy) < 1e-6) {
    const behind = walkAt(walk, now - LOOK_AHEAD_MS).at;
    dx = here.x - behind.x;
    dy = here.y - behind.y;
  }
  const [sx, sy] = iso(dx, dy);
  return directionOf(sx, sy);
}

/** Tied to WALK_SPEED, so it matches the feet only on walks not stretched to MIN_WALK_MS. */
export function gaitAt(walk: Pick<Walk, "start">, now: number): number {
  return Math.max(0, (now - walk.start) / 1000) * WALK_SPEED * GAIT_PER_TILE;
}

export const GAIT_PER_TILE = 3.4;
