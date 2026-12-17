import type { PlateFacts } from "./plates";
import { isReady, type ChecksState } from "./pulls";
import type { SessionState } from "./sessionstate";
import { stateOf } from "./states";
import type { Village } from "./village";

export type Alert = "waiting" | "fail" | "ready";

interface PullWatch {
  checks: ChecksState;
  ready: boolean;
}

/** A part is absent until its source first answers, which is what keeps a first load silent. */
export interface Watch {
  agents?: Readonly<Record<string, SessionState>>;
  /** Keyed `project#number`: PR numbers repeat across repos. */
  pulls?: Readonly<Record<string, PullWatch>>;
}

export function watchOf(village: Village | undefined, plates: Readonly<Record<string, PlateFacts>> | undefined, now: Date): Watch {
  const watch: { agents?: Record<string, SessionState>; pulls?: Record<string, PullWatch> } = {};
  if (village) {
    watch.agents = {};
    for (const apprentice of village.apprentices) watch.agents[apprentice.id] = stateOf(apprentice, village, now);
  }
  if (plates) {
    watch.pulls = {};
    for (const [project, facts] of Object.entries(plates)) {
      for (const pull of facts.pulls) watch.pulls[`${project}#${pull.number}`] = { checks: pull.checks, ready: isReady(pull) };
    }
  }
  return watch;
}

/**
 * Only an agent or PR seen on both sides can sound: one first seen already waiting, failing or ready
 * may have been so for hours — after a reload, or a `gh` hiccup that emptied a workshop's PRs for a poll.
 * The open agent never sounds waiting, since it waits after every reply of the conversation on screen.
 */
export function alertsBetween(previous: Watch, next: Watch, openAgent?: string): Alert[] {
  const alerts: Alert[] = [];
  const turned = <T>(before: Readonly<Record<string, T>> | undefined, after: Readonly<Record<string, T>> | undefined, is: (value: T) => boolean, skip?: string) =>
    before !== undefined &&
    after !== undefined &&
    Object.entries(after).some(([id, value]) => id !== skip && Object.hasOwn(before, id) && !is(before[id]!) && is(value));

  if (turned(previous.agents, next.agents, (state) => state === "waiting", openAgent)) alerts.push("waiting");
  if (turned(previous.pulls, next.pulls, (pull) => pull.checks === "fail")) alerts.push("fail");
  if (turned(previous.pulls, next.pulls, (pull) => pull.ready)) alerts.push("ready");
  return alerts;
}

export const MUTE_STORAGE_KEY = "aldea.alerts.muted";

export function loadMuted(storage: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    return storage?.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveMuted(storage: Pick<Storage, "setItem"> | undefined, muted: boolean): void {
  try {
    storage?.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
  } catch {
    // The toggle still applies for this page load without persistence.
  }
}
