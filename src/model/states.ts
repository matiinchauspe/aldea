import { computeContextTrack, type ContextTrack } from "./contextbar";
import { sessionState, type SessionState } from "./sessionstate";
import type { Apprentice, Village } from "./village";

export function stateOf(apprentice: Apprentice, village: Pick<Village, "policy">, now: Date): SessionState {
  const stallMs = village.policy === undefined ? Number.POSITIVE_INFINITY : village.policy.stallMinutes * 60_000;
  return sessionState(apprentice.facts, now, stallMs);
}

export interface Counts {
  working: number;
  waiting: number;
}

export function countStates(village: Village, now: Date): Counts {
  const counts: Counts = { working: 0, waiting: 0 };
  for (const apprentice of village.apprentices) {
    const state = stateOf(apprentice, village, now);
    if (state === "working") counts.working++;
    else if (state === "waiting") counts.waiting++;
  }
  return counts;
}

/** A `current` that stopped waiting still has a place in the id order. */
export function nextWaiting(village: Village, now: Date, current?: string): Apprentice | undefined {
  const waiting = village.apprentices
    .filter((a) => stateOf(a, village, now) === "waiting")
    .sort((a, b) => a.id.localeCompare(b.id));
  if (waiting.length === 0) return undefined;
  return waiting.find((a) => current === undefined || a.id.localeCompare(current) > 0) ?? waiting[0];
}

export interface ContextBar {
  track: ContextTrack;
  label: string;
}

export const kilo = (tokens: number) => `${Math.round(tokens / 1000)}k`;

export function contextBarOf(apprentice: Apprentice, village: Pick<Village, "policy">): ContextBar | undefined {
  const { contextTokens } = apprentice;
  if (contextTokens === undefined || village.policy === undefined) return undefined;
  const threshold = village.policy.contextThresholdTokens;
  return { track: computeContextTrack(contextTokens, threshold), label: `${kilo(contextTokens)} / ${kilo(threshold)}` };
}
