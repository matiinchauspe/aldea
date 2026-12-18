import type { ChecksState } from "./pulls";
import type { SessionState } from "./sessionstate";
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
  name: string;
  project: string;
  tokens?: string;
  flagged: boolean;
}

/** The words come from the caller so the model stays language-free. */
export interface AgentWords {
  since(time: string): string;
  waiting(minutes: number): string;
}

const clock = (iso: string): string | undefined => {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? undefined : `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
};

export function nameOf(apprentice: Apprentice, words: Pick<AgentWords, "since">): string {
  if (apprentice.ticket !== undefined) return apprentice.ticket;
  const time = apprentice.startedAt === undefined ? undefined : clock(apprentice.startedAt);
  return time === undefined ? apprentice.id.slice(0, 6) : words.since(time);
}

const SHOWN_DOING = 60;

export function datumOf(apprentice: Apprentice, state: SessionState, words: Pick<AgentWords, "waiting">, now: Date): string | undefined {
  if (state === "waiting") {
    if (apprentice.waitingSince === undefined) return undefined;
    const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(apprentice.waitingSince)) / 60_000));
    return Number.isNaN(minutes) ? undefined : words.waiting(minutes);
  }
  if (state !== "working" || apprentice.doing === undefined) return undefined;
  const flat = apprentice.doing.replace(/\s+/g, " ").trim();
  return flat.length > SHOWN_DOING ? `${flat.slice(0, SHOWN_DOING - 1)}…` : flat;
}

export function tagOf(apprentice: Apprentice, village: Pick<Village, "workshops" | "policy">, words: Pick<AgentWords, "since">): Tag {
  const { contextTokens, policy } = { contextTokens: apprentice.contextTokens, policy: village.policy };
  const workshop =
    apprentice.place === "workshop" ? village.workshops.find((w) => w.project === apprentice.project) : undefined;
  return {
    name: nameOf(apprentice, words),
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
