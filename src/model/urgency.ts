import type { Effort } from "./notebook";
import type { Badge, BadgeTone } from "./plates";
import { isReady, type Pull } from "./pulls";
import type { SessionState } from "./sessionstate";
import type { Apprentice } from "./village";

const waitStart = (apprentice: Apprentice): number => {
  const at = apprentice.waitingSince === undefined ? Number.NaN : Date.parse(apprentice.waitingSince);
  return Number.isNaN(at) ? Number.POSITIVE_INFINITY : at;
};

/** Ties and unparseable wait times keep their incoming order, because Array's sort is stable. */
export function agentsByUrgency(apprentices: readonly Apprentice[], stateOf: (apprentice: Apprentice) => SessionState): Apprentice[] {
  const waiting = apprentices.filter((a) => stateOf(a) === "waiting").sort((a, b) => waitStart(a) - waitStart(b));
  return [...waiting, ...apprentices.filter((a) => stateOf(a) !== "waiting")];
}

/** A draft with green checks is not ready, so it falls to the last rank with the PRs that have no checks. */
const pullRank =(pull: Pick<Pull, "draft" | "checks">): number => {
  if (isReady(pull)) return 0;
  if (pull.checks === "fail") return 1;
  return pull.checks === "pending" ? 2 : 3;
};

export function pullsByUrgency<T extends Pick<Pull, "draft" | "checks">>(pulls: readonly T[]): T[] {
  return [...pulls].sort((a, b) => pullRank(a) - pullRank(b));
}

const TONE_RANK: Record<BadgeTone, number> = { waiting: 0, ready: 1, fail: 2 };

const stationRank = (marks: readonly Badge[]): [number, number] => {
  const rank = Math.min(3, ...marks.map((m) => TONE_RANK[m.tone]));
  const waiting = marks.find((m) => m.tone === "waiting");
  return [rank, waiting === undefined ? 0 : -Number(waiting.text)];
};

export function stationsByUrgency<T>(stations: readonly T[], marksOf: (station: T) => readonly Badge[]): T[] {
  const ranked = stations.map((station) => ({ station, rank: stationRank(marksOf(station)) }));
  return ranked.sort((a, b) => a.rank[0] - b.rank[0] || a.rank[1] - b.rank[1]).map((r) => r.station);
}

export function foldBatons(efforts: readonly Effort[]): { newest: Effort | undefined; older: Effort[] } {
  const [newest, ...older] = [...efforts].sort((a, b) => b.mtimeMs - a.mtimeMs);
  return { newest, older };
}

export interface WorkshopSources {
  /** Absent without `ALDEA_WORKSPACE`, since there is then no `.yun/artifacts/` to read. */
  artifacts?: string;
  github?: string;
  linear?: string;
}

/** The labels come from the caller so the model stays language-free. */
export function sourcesOf(sources: WorkshopSources, words: { artifacts: string; github: string; linear: string }): { short: string; full: string } {
  const parts = [
    ...(sources.artifacts === undefined ? [] : [{ short: words.artifacts, full: `${words.artifacts} .yun/artifacts/${sources.artifacts}/` }]),
    ...(sources.github === undefined ? [] : [{ short: `${words.github} ${sources.github.split("/").pop()}`, full: `${words.github} ${sources.github}` }]),
    ...(sources.linear === undefined ? [] : [{ short: `${words.linear} ${sources.linear}`, full: `${words.linear} ${sources.linear}` }]),
  ];
  return { short: parts.map((p) => p.short).join(" · "), full: parts.map((p) => p.full).join("\n") };
}
