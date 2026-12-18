import { labelOf, type AgentWords } from "../../model/plates";
import type { SessionState } from "../../model/sessionstate";
import { stateOf } from "../../model/states";
import type { Apprentice, Tier, Village } from "../../model/village";
import { grew, tiersOf } from "../skin/levelup";

export type Entry =
  | { kind: "opened"; count: number }
  | { kind: "arrived"; who: string; place: Apprentice["place"]; workshop?: string }
  | { kind: "moved"; who: string; place: Apprentice["place"]; workshop?: string }
  | { kind: "waiting"; who: string }
  | { kind: "resumed"; who: string }
  | { kind: "stalled"; who: string }
  | { kind: "left"; who: string }
  | { kind: "levelled"; workshop: string; tier: Tier };

export const JOURNAL_LENGTH = 50;
export const FEED_MS = 6_000;
export const FEED_LINES = 3;

export interface Logged {
  id: number;
  at: number;
  entry: Entry;
}

function whereOf(apprentice: Apprentice, village: Village): { place: Apprentice["place"]; workshop?: string } {
  if (apprentice.place !== "workshop") return { place: apprentice.place };
  const workshop = village.workshops.find((w) => w.project === apprentice.project);
  return { place: "workshop", workshop: workshop?.name ?? apprentice.project };
}

export interface Shown {
  village: Village;
  states: ReadonlyMap<string, SessionState>;
}

export function shownAt(village: Village, now: Date): Shown {
  return { village, states: new Map(village.apprentices.map((a) => [a.id, stateOf(a, village, now)] as const)) };
}

/**
 * Diffed against what was shown rather than re-read at `now`, since a stall is silence crossing a threshold and
 * both sides read at one instant always agree. A whole board arriving at once is the opening, so the first frame is
 * one line rather than one per session.
 */
export function journal(shown: Shown | undefined, after: Village, now: Date, words: Pick<AgentWords, "since">): Entry[] {
  const next = new Map(after.apprentices.filter((a) => stateOf(a, after, now) !== "ended").map((a) => [a.id, a] as const));
  if (!shown) return [{ kind: "opened", count: next.size }];
  const { village: before, states } = shown;
  const previous = new Map(before.apprentices.filter((a) => states.get(a.id) !== "ended").map((a) => [a.id, a] as const));
  const entries: Entry[] = [];
  for (const [id, was] of previous) if (!next.has(id)) entries.push({ kind: "left", who: labelOf(was, before, words) });
  for (const [id, current] of next) {
    const who = labelOf(current, after, words);
    const was = previous.get(id);
    if (!was) {
      entries.push({ kind: "arrived", who, ...whereOf(current, after) });
      continue;
    }
    if (was.place !== current.place || was.project !== current.project) entries.push({ kind: "moved", who, ...whereOf(current, after) });
    const from = states.get(id);
    const to = stateOf(current, after, now);
    if (from === to) continue;
    if (to === "waiting") entries.push({ kind: "waiting", who });
    else if (to === "stalled") entries.push({ kind: "stalled", who });
    else if (from === "waiting") entries.push({ kind: "resumed", who });
  }
  for (const w of grew(tiersOf(before.workshops), after.workshops)) entries.push({ kind: "levelled", workshop: w.name, tier: w.tier });
  return entries;
}

export function record(log: readonly Logged[], fresh: readonly Entry[], at: number): Logged[] {
  const first = (log[0]?.id ?? 0) + 1;
  const written = fresh.map((entry, i) => ({ id: first + i, at, entry }));
  return written.reverse().concat(log).slice(0, JOURNAL_LENGTH);
}

export function feedOf(log: readonly Logged[], now: number): Logged[] {
  return log
    .filter((l) => now - l.at < FEED_MS)
    .slice(0, FEED_LINES)
    .reverse();
}
