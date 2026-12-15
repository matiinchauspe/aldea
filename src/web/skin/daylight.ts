import { lerp, mixHex } from "./colors";

/** Hour of day, the tint multiplied over the village and how night it is (0 day, 1 night). */
const SKY: readonly [number, string, number][] = [
  [0, "#4a5694", 1],
  [5, "#4a5694", 1],
  [6, "#a893b4", 0.6],
  [7, "#f5cbc2", 0.2],
  [8.5, "#ffffff", 0],
  [16.5, "#ffffff", 0],
  [17.6, "#ffdcab", 0.05],
  [18.8, "#f3b18a", 0.18],
  [19.6, "#7d87c2", 0.62],
  [20.5, "#4a5694", 1],
  [24, "#4a5694", 1],
];

/** Where a shadow's tip falls, in tiles per tile of height, and how dark it is (0 at night). */
export interface Sun {
  dx: number;
  dy: number;
  strength: number;
}

export interface Light {
  tint: string;
  night: number;
  sun: Sun;
}

const NO_SUN: Sun = { dx: 0, dy: 0, strength: 0 };

/** Shadows are long at dawn and dusk, short at noon, swing across the village through the day and fade out with the light. */
function sunAt(hour: number, night: number): Sun {
  if (hour <= 6 || hour >= 20) return NO_SUN;
  const s = (hour - 6) / 14;
  const across = lerp(-1, 1, s);
  const length = 0.35 + 1.9 * Math.pow(Math.abs(s - 0.5) * 2, 2);
  const strength = 0.27 * (1 - night) * Math.min(1, (hour - 6) / 0.8, (20 - hour) / 0.8);
  return { dx: across * length, dy: (0.5 - across) * length, strength };
}

export function hourOf(date: Date): number {
  return date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
}

export function skyAt(hour: number): Light {
  const h = ((hour % 24) + 24) % 24;
  for (let i = 0; i < SKY.length - 1; i++) {
    const [h0, c0, n0] = SKY[i]!;
    const [h1, c1, n1] = SKY[i + 1]!;
    if (h >= h0 && h <= h1) {
      const k = (h - h0) / (h1 - h0);
      const night = lerp(n0, n1, k);
      return { tint: mixHex(c0, c1, k), night, sun: sunAt(h, night) };
    }
  }
  return { tint: "#ffffff", night: 0, sun: NO_SUN };
}

export type Phase = "dawn" | "day" | "golden" | "dusk" | "night";

/** Boundaries follow the `SKY` stops, so the pill cannot disagree with the light. */
export function phaseAt(hour: number): Phase {
  const h = ((hour % 24) + 24) % 24;
  if (h <= 5 || h >= 20.5) return "night";
  if (h < 8.5) return "dawn";
  if (h <= 16.5) return "day";
  return h <= 18.8 ? "golden" : "dusk";
}

const two = (n: number) => String(n).padStart(2, "0");

/** The epsilon keeps 7:05 from reading 07:04 once the minutes went through a division. */
export function timeOfHour(hour: number): string {
  const minutes = Math.floor((((hour % 24) + 24) % 24) * 60 + 1e-6);
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
}

export function clockTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/** Lit from dusk on, as the lanterns and windows read the same number. */
export const LANTERN_NIGHT = 0.45;
export const lanternsLit = (light: Light) => light.night > LANTERN_NIGHT;

export interface NightFinish {
  top: string;
  bottom: string;
  /** How strongly each large glow hazes the ground around it, as a share of the glow's own alpha. */
  halo: number;
}

/**
 * The multiply tint alone leaves the night grass a saturated teal; this cool grade and the glow haze
 * turn it the moonlit grey-blue of the prototype.
 */
export function nightFinish(night: number): NightFinish | undefined {
  if (night <= 0) return undefined;
  return {
    top: `rgba(90,110,190,${0.06 * night})`,
    bottom: `rgba(10,15,40,${0.1 * night})`,
    halo: 0.22 * night,
  };
}

export interface Grade {
  top: string;
  bottom: string;
}

/** Warm sun from the top, cool shade at the foot of the frame; it gives way to the night grade as the night comes in. */
export function dayGrade(night: number): Grade | undefined {
  const day = 1 - night;
  if (day <= 0) return undefined;
  return { top: `rgba(255,232,190,${0.07 * day})`, bottom: `rgba(70,95,120,${0.06 * day})` };
}

export const vignetteAt = (night: number) => 0.42 - 0.2 * night;
