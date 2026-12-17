export function hash(text: string): number {
  let h = 2166136261;
  for (const ch of text) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic noise in [0, 1) for decoration, so a repaint never shifts a window or a tuft. */
export function noise(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export function hslHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const light = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => light - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return "#" + [f(0), f(8), f(4)].map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
}

export function workshopColor(project: string): string {
  return hslHex(hash(project) % 360, 38, 36);
}

export type Rgb = [number, number, number];

export function hueOf(color: string): number {
  const [r, g, b] = parseHex(color).map((v) => v / 255) as Rgb;
  const max = Math.max(r, g, b);
  const span = max - Math.min(r, g, b);
  if (span === 0) return 0;
  const h = max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return h * 60;
}

const EARTH_HUE = 22;

/**
 * A saturated project colour on a whole roof shouts over the village. The roof keeps a hint of its
 * hue, pulled into the band of the prototype's brown tiles: mixing toward brown in RGB greys the
 * blues and greens out instead.
 */
export function roofColor(color: string): string {
  const offset = ((hueOf(color) - EARTH_HUE + 540) % 360) - 180;
  return hslHex((EARTH_HUE + offset / 7 + 360) % 360, 28, 32);
}

export const TRIBELESS = "#8a8178";

/** Too dark and grey to tell tribes apart on a figure this small, so the cloth keeps only the hue. */
export function tribeCloth(color: string): string {
  return hslHex(hueOf(color), 62, 48);
}

export function parseHex(color: string): Rgb {
  const raw = color.replace("#", "");
  const full = raw.length === 3 ? [...raw].map((c) => c + c).join("") : raw;
  return [parseInt(full.slice(0, 2), 16), parseInt(full.slice(2, 4), 16), parseInt(full.slice(4, 6), 16)];
}

const toHex = (rgb: Rgb) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");

export function shade(color: string, factor: number): string {
  const [r, g, b] = parseHex(color);
  const c = (v: number) => Math.max(0, Math.min(255, Math.round(v * factor)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}

export function rgba(color: string, alpha: number): string {
  const [r, g, b] = parseHex(color);
  return `rgba(${r},${g},${b},${alpha})`;
}

export function mixHex(a: string, b: string, t: number): string {
  const [ar, ag, ab] = parseHex(a);
  const [br, bg, bb] = parseHex(b);
  return toHex([ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t]);
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
