import type { Apprentice, Tier, Village, Workshop } from "../../model/village";
import type { Work } from "../../model/gathering";
import { stateOf } from "../../model/states";
import { hash } from "./colors";
import type { Diamond } from "./camera";
import { iso, TH, TW, type Rect } from "./iso";

export type StyleKey = "house" | "mill" | "tower" | "barn" | "hall" | "forge";
export type Roof = "gableX" | "gableY" | "pyramid";
export type Texture = "timber" | "plaster" | "stone" | "plank";

export interface Style {
  kind: StyleKey;
  w: number;
  d: number;
  /** Wall height and roof rise in pixels. */
  H: number;
  rh: number;
  wall: string;
  tex: Texture;
  roof: Roof;
  inner: string;
  floor: "plank" | "stone";
}

export const STYLES: Record<StyleKey, Style> = {
  house: { kind: "house", w: 4.4, d: 3.8, H: 46, rh: 30, wall: "#f0e3c6", tex: "timber", roof: "gableX", inner: "#e2d2b0", floor: "plank" },
  mill: { kind: "mill", w: 3.8, d: 3.6, H: 56, rh: 32, wall: "#eadcc0", tex: "plaster", roof: "pyramid", inner: "#d8c7a5", floor: "plank" },
  tower: { kind: "tower", w: 3.2, d: 3.2, H: 86, rh: 38, wall: "#d3c6ae", tex: "stone", roof: "pyramid", inner: "#c4b597", floor: "plank" },
  barn: { kind: "barn", w: 4.8, d: 4.0, H: 44, rh: 36, wall: "#a8442f", tex: "plank", roof: "gableX", inner: "#c99a6a", floor: "plank" },
  hall: { kind: "hall", w: 4.8, d: 3.8, H: 48, rh: 18, wall: "#efe8d8", tex: "plaster", roof: "gableX", inner: "#e4dccb", floor: "stone" },
  forge: { kind: "forge", w: 4.2, d: 3.6, H: 50, rh: 30, wall: "#958774", tex: "stone", roof: "gableX", inner: "#7d6f5f", floor: "stone" },
};

const FREE_STYLES: StyleKey[] = ["house", "mill", "tower", "barn", "hall"];

export function styleFor(workshop: Workshop): Style {
  const named = workshop.building as StyleKey | undefined;
  if (named && Object.hasOwn(STYLES, named)) return STYLES[named];
  if (workshop.inForge) return STYLES.forge;
  return STYLES[FREE_STYLES[hash(workshop.project) % FREE_STYLES.length]!];
}

/** Each tier is the same building bigger; a plot is sized for the Hall, so growth never reaches a neighbour. */
export const TIER_SCALE: Record<Tier, number> = { cabin: 0.7, house: 0.8, hall: 0.92 };

export interface Footprint {
  /** `x`, `y`, `w`, `d` in tiles; `H`, `rh` in pixels. */
  x: number;
  y: number;
  w: number;
  d: number;
  H: number;
  rh: number;
}

export function footprintOf(workshop: Workshop): Footprint {
  const style = styleFor(workshop);
  const k = TIER_SCALE[workshop.tier];
  const w = style.w * k;
  const d = style.d * k;
  return { x: workshop.plot.x - w / 2, y: workshop.plot.y - d / 2, w, d, H: style.H * k, rh: style.rh * k };
}

/** Staggered so each nameplate sits on its own line instead of over its neighbour's. */
export function standingSpot(workshop: Workshop, index: number): { x: number; y: number } {
  const side = (index % 2) * 0.5;
  const front = workshop.plot.y + footprintOf(workshop).d / 2 + 0.9;
  return { x: workshop.plot.x + 0.3 + index * 0.6 + side, y: front + index * 0.6 - side };
}

export function scaffoldSpot(workshop: Workshop, n: number): { x: number; y: number } {
  const f = footprintOf(workshop);
  return { x: workshop.plot.x + f.w / 2 + 0.9 + Math.floor(n / 3) * 0.8, y: workshop.plot.y - f.d / 2 + 0.2 + (n % 3) * 0.8 };
}

export function workSpot(work: Work, workshop: Workshop | undefined): { x: number; y: number } | undefined {
  if (work.at) return work.at;
  return workshop ? scaffoldSpot(workshop, work.n) : undefined;
}

/** Tenaza's state wins over the tool: only a working apprentice is at its work. */
export function destinationOf(
  village: Village,
  apprentice: Apprentice,
  standing: { x: number; y: number },
  now: Date,
  workshops: ReadonlyMap<string, Workshop>,
): { at: { x: number; y: number }; key: string } {
  const work = apprentice.work && stateOf(apprentice, village, now) === "working" ? apprentice.work : undefined;
  const at = work && workSpot(work, workshops.get(apprentice.project));
  return at ? { at, key: `${work!.site}#${work!.n}` } : { at: standing, key: "stand" };
}

export function outskirtsSpot(at: { x: number; y: number }, index: number): { x: number; y: number } {
  const side = (index % 2) * 0.5;
  return { x: at.x - 1.5 + index * 0.6 + side, y: at.y - 1.5 + index * 0.6 - side };
}

/** Rows of six south of the fountain, so a crowd waiting for labels stays on the flagstones and off the basin. */
export function squareSpot(index: number): { x: number; y: number } {
  const col = index % 6;
  const row = Math.floor(index / 6);
  return { x: -1.8 + col * 0.7, y: 1.45 + row * 0.65 + (col % 2) * 0.3 };
}

/** The scene and the camera both read this, so they never disagree. */
export function apprenticeSpots(village: Village): Map<string, { x: number; y: number }> {
  const workshops = new Map(village.workshops.map((w) => [w.project, w] as const));
  const byPlace = new Map<string, number>();
  const spots = new Map<string, { x: number; y: number }>();
  const members = forgeMembers(village.workshops);
  for (const apprentice of village.apprentices) {
    const workshop = apprentice.place === "workshop" ? workshops.get(apprentice.project) : undefined;
    if (apprentice.place === "workshop" && !workshop) continue;
    const place = workshop ? workshop.project : `\0${apprentice.place}`;
    const index = byPlace.get(place) ?? 0;
    byPlace.set(place, index + 1);
    const spot = workshop?.inForge
      ? forgeStandingSpot(members.indexOf(workshop), members.length, index)
      : workshop
        ? standingSpot(workshop, index)
        : apprentice.place === "square"
          ? squareSpot(index)
          : outskirtsSpot(village.outskirts, index);
    spots.set(apprentice.id, spot);
  }
  return spots;
}

export const SQUARE_HALF = 2.5;
export const FORGE_YARD = { x0: -9.3, x1: 9.3, y0: -13, y1: -2.75 };

export const FORGE_BODY: Footprint = { x: -7, y: -11.8, w: 14, d: 4.6, H: 56, rh: 32 };
const FORGE_BAY_MAX = 3.2;

/** In slot order, the order the model hands out Forge plots in, so bays keep their order as tools arrive. */
export function forgeMembers(workshops: readonly Workshop[]): Workshop[] {
  return workshops.filter((w) => w.inForge).sort((a, b) => a.plot.y - b.plot.y || a.plot.x - b.plot.x);
}

export function forgeBay(index: number, count: number): { x0: number; x1: number } {
  const width = Math.min(FORGE_BAY_MAX, FORGE_BODY.w / Math.max(count, 1));
  const start = FORGE_BODY.x + (FORGE_BODY.w - width * count) / 2;
  return { x0: start + index * width, x1: start + (index + 1) * width };
}

export function forgeStandingSpot(index: number, count: number, person: number): { x: number; y: number } {
  const bay = forgeBay(index, count);
  const front = FORGE_BODY.y + FORGE_BODY.d + 1;
  return { x: (bay.x0 + bay.x1) / 2 - 0.3 + (person % 2) * 0.6, y: front + Math.floor(person / 2) * 0.7 + (person % 2) * 0.35 };
}

export const OUTSKIRTS_HALF = 4;

const ISLAND_MARGIN = 12;
const MIN_ISLAND = 28;
const SOIL_DEPTH = 34;

export function islandRadius(village: Village): number {
  let reach = 0;
  for (const w of village.workshops) reach = Math.max(reach, Math.abs(w.plot.x), Math.abs(w.plot.y));
  reach = Math.max(reach, Math.abs(village.outskirts.x) + OUTSKIRTS_HALF, Math.abs(village.outskirts.y) + OUTSKIRTS_HALF);
  return Math.max(MIN_ISLAND, Math.ceil(reach + ISLAND_MARGIN));
}

export function islandBounds(radius: number): Rect {
  const left = iso(-radius, radius);
  const right = iso(radius, -radius);
  return { minX: left[0], maxX: right[0], minY: iso(-radius, -radius)[1], maxY: iso(radius, radius)[1] + SOIL_DEPTH };
}

/** Half a tile in from the rim, so the grass's edge stroke never shows either. */
const RIM = 0.5;

export function islandTop(radius: number): Diamond {
  return { cx: 0, cy: 0, halfW: (radius - RIM) * TW, halfH: (radius - RIM) * TH };
}

export function entrance(village: Village): { x: number; y: number } {
  const radius = islandRadius(village) - 5;
  return { x: radius * Math.SQRT1_2, y: radius * Math.SQRT1_2 };
}

export function lanterns(village: Village): { x: number; y: number }[] {
  const posts: { x: number; y: number }[] = [];
  const c = SQUARE_HALF + 0.4;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    // The avenue runs the x = y diagonal, so the south corner steps off it instead of standing on the road.
    const off = sx === 1 && sy === 1 ? 0.6 : 0;
    posts.push({ x: sx * c + off, y: sy * c - off });
  }
  const gate = entrance(village);
  for (const side of [-1, 1]) posts.push({ x: gate.x + side * 1.6, y: gate.y - side * 1.6 });
  for (const w of village.workshops) {
    if (w.inForge) continue;
    const f = footprintOf(w);
    posts.push({ x: w.plot.x + f.w / 2 + 0.6, y: w.plot.y + f.d / 2 + 0.3 });
  }
  if (village.workshops.some((w) => w.inForge)) {
    const front = FORGE_BODY.y + FORGE_BODY.d + 0.7;
    for (const x of [FORGE_BODY.x - 0.4, 0, FORGE_BODY.x + FORGE_BODY.w + 0.4]) posts.push({ x, y: front });
  }
  return posts;
}

export function keepClear(village: Village): { x0: number; y0: number; x1: number; y1: number }[] {
  const boxes = [{ x0: -SQUARE_HALF - 2, y0: -SQUARE_HALF - 2, x1: SQUARE_HALF + 2, y1: SQUARE_HALF + 2 }];
  for (const w of village.workshops) boxes.push({ x0: w.plot.x - 4, y0: w.plot.y - 3.5, x1: w.plot.x + 4, y1: w.plot.y + 5 });
  const o = village.outskirts;
  boxes.push({ x0: o.x - OUTSKIRTS_HALF - 1, y0: o.y - OUTSKIRTS_HALF - 1, x1: o.x + OUTSKIRTS_HALF + 1, y1: o.y + OUTSKIRTS_HALF + 1 });
  if (village.workshops.some((w) => w.inForge)) {
    boxes.push({ x0: FORGE_YARD.x0 - 1, y0: FORGE_YARD.y0 - 1, x1: FORGE_YARD.x1 + 1, y1: FORGE_YARD.y1 + 1 });
  }
  return boxes;
}

/** The camera's first framing: every plot, the Square and the sign, not the whole island. */
export function villageBounds(village: Village): Rect {
  const xs: number[] = [];
  const ys: number[] = [];
  const reach = (x: number, y: number) => {
    for (const [px, py] of [iso(x - 3, y - 3), iso(x + 3, y + 3), iso(x - 3, y + 4), iso(x + 3, y - 3, 100)]) {
      xs.push(px);
      ys.push(py);
    }
  };
  reach(0, 0);
  const gate = entrance(village);
  reach(gate.x, gate.y);
  reach(village.outskirts.x, village.outskirts.y);
  for (const w of village.workshops) reach(w.plot.x, w.plot.y);
  if (village.workshops.some((w) => w.inForge)) {
    reach(FORGE_YARD.x0, FORGE_YARD.y0);
    reach(FORGE_YARD.x1, FORGE_YARD.y1);
  }
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}
