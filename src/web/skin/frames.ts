import { LOD_ZOOM } from "./scene";

export interface Liveliness {
  reduced: boolean;
  /** Lanterns lit: fireflies drift all night. */
  lit: boolean;
  walks: number;
  beats: number;
  owned: number;
  zoom: number;
  /** Focus is in the terminal panel or a field. */
  typing: boolean;
  /** A worker at its site, a sleeper and a waiter all move in place; asked last, since it reads every apprentice. */
  restless: () => boolean;
}

/** Clouds and birds still drift smoothly at this rate, for about half the idle main-thread cost of the full one. */
export const AMBIENT_FPS = 30;

/** A steady frame stream delays each typed key's echo; a faster heartbeat lengthens the slowest. */
export const TYPING_FPS = 1;

export type Pace = "every" | "ambient" | "typing" | "rest";

/** Clouds, birds, critters and smoke drift whenever the near view draws them, so only the far view can rest. */
export function paceOf(v: Liveliness): Pace {
  if (v.reduced) return "rest";
  const pace = v.lit || v.walks > 0 || v.beats > 0 || v.owned > 0 || v.restless() ? "every" : v.zoom >= LOD_ZOOM ? "ambient" : "rest";
  return v.typing && pace !== "rest" ? "typing" : pace;
}

export function gapOf(pace: Pace): number | undefined {
  if (pace === "rest") return undefined;
  if (pace === "every") return 0;
  return 1000 / (pace === "typing" ? TYPING_FPS : AMBIENT_FPS);
}
