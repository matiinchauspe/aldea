import type { Apprentice } from "../../model/village";

export interface Spot {
  x: number;
  y: number;
}

export const WALK_MS = 3000;

export interface Walk {
  apprentice: Apprentice;
  color: string;
  from: Spot;
  to: Spot;
  start: number;
  leaving: boolean;
}

export function walkAt(walk: Walk, now: number): { at: Spot; done: boolean } {
  const k = Math.min(1, Math.max(0, (now - walk.start) / WALK_MS));
  return { at: { x: walk.from.x + (walk.to.x - walk.from.x) * k, y: walk.from.y + (walk.to.y - walk.from.y) * k }, done: k >= 1 };
}

export interface Seen {
  apprentice: Apprentice;
  color: string;
  at: Spot;
}

export interface WalkState {
  /** The last village's apprentices; undefined until the first village, which must not make everyone walk in. */
  seen: Map<string, Seen> | undefined;
  walks: Map<string, Walk>;
}

/** A neighbour leaving shifts a standing spot a little, which is no walk; changing place or workshop is. */
function moved(was: Apprentice, now: Apprentice): boolean {
  return was.place !== now.place || was.project !== now.project;
}

/** An ended session leaves the board, so its absence is what makes the apprentice walk out. */
export function advanceWalks(state: WalkState, next: Map<string, Seen>, square: Spot, gate: Spot, now: number): WalkState {
  const walks = new Map(state.walks);
  if (state.seen !== undefined) {
    for (const [id, was] of state.seen) {
      if (!next.has(id)) walks.set(id, { ...was, from: was.at, to: gate, start: now, leaving: true });
    }
    for (const [id, entry] of next) {
      const walk = walks.get(id);
      if (!state.seen.has(id)) walks.set(id, { ...entry, from: square, to: entry.at, start: now, leaving: false });
      else if (walk) walks.set(id, { ...walk, to: entry.at });
      else if (moved(state.seen.get(id)!.apprentice, entry.apprentice)) {
        walks.set(id, { ...entry, from: state.seen.get(id)!.at, to: entry.at, start: now, leaving: false });
      }
    }
  }
  return { seen: next, walks };
}

export function pruneWalks(walks: Map<string, Walk>, now: number): Map<string, Walk> {
  return new Map([...walks].filter(([, walk]) => !walkAt(walk, now).done));
}
