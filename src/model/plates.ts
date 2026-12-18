import { cycleNext } from "./cycle";
import { isReady, type ChecksState } from "./pulls";
import type { SessionState } from "./sessionstate";
import { contextBarOf, kilo, stateOf } from "./states";
import { projectName, type Apprentice, type Village, type Workshop } from "./village";

export interface PlateFacts {
  /** As `linear:<TEAM>` or `artifacts:<folder>`. */
  sources?: string[];
  /** One entry per open ticket, true where it is AFK. */
  board?: boolean[];
  pulls: { number: number; checks: ChecksState; draft: boolean }[];
}

export type BadgeTone = "waiting" | "ready" | "fail";

export interface Badge {
  text: string;
  tone: BadgeTone;
}

export function badgesOf(facts: PlateFacts | undefined, waiting: number): Badge[] {
  const badges: Badge[] = [];
  if (waiting > 0) badges.push({ text: String(waiting), tone: "waiting" });
  const pulls = facts?.pulls ?? [];
  const ready = pulls.filter(isReady).length;
  const failing = pulls.filter((pull) => pull.checks === "fail").length;
  if (ready > 0) badges.push({ text: `${ready > 1 ? `${ready} ` : ""}PR ✓`, tone: "ready" });
  if (failing > 0) badges.push({ text: `${failing > 1 ? `${failing} ` : ""}PR ✕`, tone: "fail" });
  return badges;
}

export type PullKind = "ready" | "failing";

const isKind = (pull: PlateFacts["pulls"][number], kind: PullKind) => (kind === "ready" ? isReady(pull) : pull.checks === "fail");

export function pullCount(plates: Readonly<Record<string, PlateFacts>> | undefined, kind: PullKind): number {
  return Object.values(plates ?? {}).reduce((sum, facts) => sum + facts.pulls.filter((pull) => isKind(pull, kind)).length, 0);
}

export function nextWorkshopWith(
  village: Pick<Village, "workshops">,
  plates: Readonly<Record<string, PlateFacts>> | undefined,
  kind: PullKind,
  current?: string,
): Workshop | undefined {
  return cycleNext(
    village.workshops.filter((w) => plates?.[w.project]?.pulls.some((pull) => isKind(pull, kind))),
    (w) => w.project,
    current,
  );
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

const pad = (n: number) => String(n).padStart(2, "0");

const clock = (iso: string | undefined, seconds = false): string | undefined => {
  const at = new Date(iso ?? Number.NaN);
  if (Number.isNaN(at.getTime())) return undefined;
  const minute = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
  return seconds ? `${minute}:${pad(at.getSeconds())}` : minute;
};

/** `among` is whoever else may be on screen with it. */
export function nameOf(apprentice: Apprentice, words: Pick<AgentWords, "since">, among: readonly Apprentice[] = []): string {
  if (apprentice.ticket !== undefined) return apprentice.ticket;
  const time = clock(apprentice.startedAt);
  if (time === undefined) return apprentice.id.slice(0, 6);
  const peers = among.filter(
    (a) => a.id !== apprentice.id && a.ticket === undefined && a.place === apprentice.place && a.project === apprentice.project,
  );
  if (!peers.some((a) => clock(a.startedAt) === time)) return words.since(time);
  const exact = clock(apprentice.startedAt, true)!;
  if (!peers.some((a) => clock(a.startedAt, true) === exact)) return words.since(exact);
  return `${words.since(exact)} · ${apprentice.id.slice(0, 4)}`;
}

/** Where its workshop's own view does not already say where the agent is. */
export function labelOf(apprentice: Apprentice, village: Pick<Village, "workshops" | "apprentices">, words: Pick<AgentWords, "since">): string {
  const workshop =
    apprentice.place === "workshop" ? village.workshops.find((w) => w.project === apprentice.project) : undefined;
  return `${nameOf(apprentice, words, village.apprentices)} · ${workshop?.name ?? projectName(apprentice.project)}`;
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

export function tagOf(apprentice: Apprentice, village: Pick<Village, "workshops" | "policy" | "apprentices">, words: Pick<AgentWords, "since">): Tag {
  const { contextTokens, policy } = { contextTokens: apprentice.contextTokens, policy: village.policy };
  const workshop =
    apprentice.place === "workshop" ? village.workshops.find((w) => w.project === apprentice.project) : undefined;
  return {
    name: nameOf(apprentice, words, village.apprentices),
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

export function waitingByProject(village: Pick<Village, "apprentices" | "policy">, now: Date): Map<string, number> {
  const waiting = new Map<string, number>();
  for (const a of village.apprentices) {
    if (a.place === "workshop" && stateOf(a, village, now) === "waiting") waiting.set(a.project, (waiting.get(a.project) ?? 0) + 1);
  }
  return waiting;
}
