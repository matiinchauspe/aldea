import type { ChecksState } from "./pulls";
import { contextBarOf, kilo } from "./states";
import { projectName, type Apprentice, type Village } from "./village";

/** Undefined `tickets` means the sources could not say. */
export interface PlateFacts {
  /** As `linear:<TEAM>` or `artifacts:<folder>`. */
  sources?: string[];
  tickets?: number;
  /** One entry per open ticket, true where it is AFK. */
  board?: boolean[];
  pulls: { number: number; checks: ChecksState; draft: boolean }[];
}

export type BadgeTone = "tickets" | "pass" | "fail" | "pending" | "none" | "more";

export interface Badge {
  text: string;
  tone: BadgeTone;
}

const SHOWN_PULLS = 2;
const GLYPH: Record<ChecksState, string> = { pass: " ✓", fail: " ✕", pending: " ⏳", none: "" };

export function badgesOf(facts: PlateFacts | undefined): Badge[] {
  if (!facts) return [];
  const badges: Badge[] = [];
  if (facts.tickets) badges.push({ text: `▤ ${facts.tickets}`, tone: "tickets" });
  for (const pull of facts.pulls.slice(0, SHOWN_PULLS)) {
    badges.push({ text: `PR #${pull.number}${GLYPH[pull.checks]}`, tone: pull.checks });
  }
  if (facts.pulls.length > SHOWN_PULLS) badges.push({ text: `+${facts.pulls.length - SHOWN_PULLS}`, tone: "more" });
  return badges;
}

export function sourceLine(sources: readonly string[] | undefined, none: string): string {
  if (!sources?.length) return none;
  return sources
    .map((source) => (source.startsWith("artifacts:") ? `.yun/artifacts/${source.slice("artifacts:".length)}` : source))
    .join(" · ");
}

export interface Tag {
  ticket: string;
  project: string;
  tokens?: string;
  flagged: boolean;
}

/** The words come from the caller so the model stays language-free. */
export function tagOf(apprentice: Apprentice, village: Pick<Village, "workshops" | "policy">, unlabelled: string): Tag {
  const { contextTokens, policy } = { contextTokens: apprentice.contextTokens, policy: village.policy };
  const workshop =
    apprentice.place === "workshop" ? village.workshops.find((w) => w.project === apprentice.project) : undefined;
  return {
    ticket: apprentice.ticket ?? unlabelled,
    project: workshop?.name ?? projectName(apprentice.project),
    tokens: contextTokens === undefined ? undefined : kilo(contextTokens),
    flagged: contextBarOf(apprentice, village)?.track.flagged ?? false,
  };
}

export function tribesOf(village: Pick<Village, "apprentices">): Map<string, number> {
  const tribes = new Map<string, number>();
  for (const a of village.apprentices) {
    if (a.place === "workshop") tribes.set(a.project, (tribes.get(a.project) ?? 0) + 1);
  }
  return tribes;
}
