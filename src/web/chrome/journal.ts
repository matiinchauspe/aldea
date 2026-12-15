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

export const JOURNAL_LENGTH = 6;

function whereOf(apprentice: Apprentice, village: Village): { place: Apprentice["place"]; workshop?: string } {
  if (apprentice.place !== "workshop") return { place: apprentice.place };
  const workshop = village.workshops.find((w) => w.project === apprentice.project);
  return { place: "workshop", workshop: workshop?.name ?? apprentice.project };
}

/** A whole board arriving at once is the opening, so the first frame is one line rather than one per session. */
export function journal(before: Village | undefined, after: Village, now: Date): Entry[] {
  const live = (village: Village) =>
    new Map(village.apprentices.filter((a) => stateOf(a, village, now) !== "ended").map((a) => [a.id, a] as const));
  const next = live(after);
  if (!before) return [{ kind: "opened", count: next.size }];
  const previous = live(before);
  const entries: Entry[] = [];
  for (const [id, was] of previous) if (!next.has(id)) entries.push({ kind: "left", who: was.nameplate });
  for (const [id, current] of next) {
    const who = current.nameplate;
    const was = previous.get(id);
    if (!was) {
      entries.push({ kind: "arrived", who, ...whereOf(current, after) });
      continue;
    }
    if (was.place !== current.place || was.project !== current.project) entries.push({ kind: "moved", who, ...whereOf(current, after) });
    const from = stateOf(was, before, now);
    const to = stateOf(current, after, now);
    if (from === to) continue;
    if (to === "waiting") entries.push({ kind: "waiting", who });
    else if (to === "stalled") entries.push({ kind: "stalled", who });
    else if (from === "waiting") entries.push({ kind: "resumed", who });
  }
  for (const w of grew(tiersOf(before.workshops), after.workshops)) entries.push({ kind: "levelled", workshop: w.name, tier: w.tier });
  return entries;
}

export function record(log: readonly Entry[], fresh: readonly Entry[]): Entry[] {
  return [...fresh].reverse().concat(log).slice(0, JOURNAL_LENGTH);
}
