import type { SessionState } from "../../model/sessionstate";

/** What a desk's screen shows: its occupant's state, or `off` when the desk is free. */
export type Screen = "working" | "waiting" | "idle" | "off";

/** A workshop has four desks; anyone past the fourth stands. */
export const DESKS = 4;
/** The back-wall board pins two rows of four. */
export const BOARD_CARDS = 8;

export function screenOf(state: SessionState | undefined): Screen {
  if (state === undefined) return "off";
  return state === "working" || state === "waiting" ? state : "idle";
}

/** `phase` staggers the working flicker, so a row of busy desks does not blink in step. */
export function screenFill(screen: Screen, seconds: number, phase: number): string {
  if (screen === "waiting") return Math.sin(seconds * 6) > 0 ? "#ffb347" : "#ff8a3d";
  if (screen === "working") return Math.sin(seconds * 12 + phase) > 0 ? "#86d6ff" : "#a8e4ff";
  return screen === "idle" ? "#6a7da8" : "#1e2a33";
}

/** A free desk's dark screen casts no light. */
export function screenGlow(screen: Screen): string | undefined {
  if (screen === "off") return undefined;
  return screen === "waiting" ? "255,150,60" : "120,200,255";
}

export const cardFill = (afk: boolean) => (afk ? "#d4efd9" : "#ffe0a8");
