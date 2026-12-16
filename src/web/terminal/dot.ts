import type { SessionState } from "../../model/sessionstate";

export type Dot = "waiting" | "working" | "idle";

export function dotOf(state: SessionState | undefined, closed: boolean): Dot {
  if (closed) return "idle";
  return state === "waiting" || state === "working" ? state : "idle";
}
