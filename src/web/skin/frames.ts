import { LOD_ZOOM } from "./scene";

export interface Liveliness {
  reduced: boolean;
  /** Lanterns lit: fireflies drift all night. */
  lit: boolean;
  walks: number;
  beats: number;
  owned: number;
  zoom: number;
  /** A worker at its site, a sleeper and a waiter all move in place; asked last, since it reads every apprentice. */
  restless: () => boolean;
}

/** Drifting clouds and birds still read smoothly here, and an idle village of 60 workshops spends about half the main-thread time of the full rate. */
export const AMBIENT_FPS = 30;

/** Frames the loop wants: every one, a throttled stream for ambient life alone, or none. */
export type Pace = "every" | "ambient" | "rest";

/** Clouds, birds, critters and smoke drift whenever the near view draws them, so only the far view can rest. */
export function paceOf(v: Liveliness): Pace {
  if (v.reduced) return "rest";
  if (v.lit || v.walks > 0 || v.beats > 0 || v.owned > 0 || v.restless()) return "every";
  return v.zoom >= LOD_ZOOM ? "ambient" : "rest";
}
