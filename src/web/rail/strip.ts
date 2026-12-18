import { nameOf, type AgentWords } from "../../model/plates";
import type { SessionState } from "../../model/sessionstate";
import type { Apprentice } from "../../model/village";
import { dotOf, type Dot } from "../terminal/dot";

export interface StripEntry {
  id: string;
  name: string;
  dot: Dot;
}

export function stripOf(agents: readonly Apprentice[], stateOf: (agent: Apprentice) => SessionState, words: Pick<AgentWords, "since">): StripEntry[] {
  return agents.map((agent) => ({ id: agent.id, name: nameOf(agent, words, agents), dot: dotOf(stateOf(agent), false) }));
}
