import { t, type Key, type Lang } from "../../i18n";
import type { AgentWords } from "../../model/plates";
import type { SessionState } from "../../model/sessionstate";

export const STATE_KEY: Record<SessionState, Key> = {
  working: "stateWorking",
  waiting: "stateWaiting",
  stalled: "stateStalled",
  ended: "stateEnded",
};

export function agentWords(lang: Lang): AgentWords {
  return {
    since: (time) => t(lang, "agentSince", { time }),
    waiting: (minutes) => t(lang, "agentWaiting", { minutes }),
  };
}
