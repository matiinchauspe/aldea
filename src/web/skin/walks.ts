import type { Apprentice } from "../../model/village";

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
}

function lengthOf(path: Spot[]): number {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += Math.hypot(path[i]!.x - path[i - 1]!.x, path[i]!.y - path[i - 1]!.y);
  return total;
}

function walkTo(path: Spot[], now: number): Pick<Walk, "path" | "start" | "duration"> {
  return { path, start: now, duration: Math.max(MIN_WALK_MS, (lengthOf(path) / WALK_SPEED) * 1000) };
}

export function walkAt(walk: Walk, now: number): { at: Spot; done: boolean } {
  const k = Math.min(1, Math.max(0, (now - walk.start) / walk.duration));
  const { path } = walk;
  let left = k * lengthOf(path);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const leg = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= leg && leg > 0) return { at: { x: a.x + ((b.x - a.x) * left) / leg, y: a.y + ((b.y - a.y) * left) / leg }, done: k >= 1 };
    left -= leg;
  }
  return { at: path[path.length - 1]!, done: k >= 1 };
}

export interface Seen {
  apprentice: Apprentice;
  color: string;
  at: Spot;
  /** Keeps a spot that merely shifted from counting as a trip: only a change of destination walks. */
  dest: string;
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

/** An ended session leaves the board, so its absence is what makes the apprentice walk out. */
export function advanceWalks(state: WalkState, next: Map<string, Seen>, square: Spot, gate: Spot, now: number, route: Route): WalkState {
  const walks = new Map(state.walks);
  if (state.seen !== undefined) {
    const here = (id: string, was: Seen) => {
      const walk = walks.get(id);
      return walk && !walk.leaving ? walkAt(walk, now).at : was.at;
    };
    for (const [id, was] of state.seen) {
      if (!next.has(id)) walks.set(id, { ...was, ...walkTo(route(here(id, was), gate), now), leaving: true });
    }
    for (const [id, entry] of next) {
      const walk = walks.get(id);
      const was = state.seen.get(id);
      if (!was) walks.set(id, { ...entry, ...walkTo(route(square, entry.at), now), leaving: false });
      else if (moved(was, entry)) walks.set(id, { ...entry, ...walkTo(route(here(id, was), entry.at), now), leaving: false });
      else if (walk) walks.set(id, { ...walk, path: [...walk.path.slice(0, -1), entry.at] });
    }
  }
  return { seen: next, walks };
}

export function pruneWalks(walks: Map<string, Walk>, now: number): Map<string, Walk> {
  return new Map([...walks].filter(([, walk]) => !walkAt(walk, now).done));
}
