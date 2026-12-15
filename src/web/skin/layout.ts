import type { Apprentice, Tier, Village, Workshop } from "../../model/village";
import type { Work } from "../../model/gathering";
import { overflowFor } from "../../model/pockets";
import { bandRadius } from "../../model/rings";
import { stateOf } from "../../model/states";
import { hash } from "./colors";
import { iso, type Rect } from "./iso";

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
  hall: { kind: "hall", w: 4.8, d: 3.8, H: 48, rh: 18, wall: "#efe8d8", tex: "plaster", roof: "gableX", inner: "#e4dccb", floor: "plank" },
  forge: { kind: "forge", w: 4.2, d: 3.6, H: 50, rh: 30, wall: "#958774", tex: "stone", roof: "gableY", inner: "#7d6f5f", floor: "stone" },
};

const FREE_STYLES: StyleKey[] = ["house", "mill", "tower", "barn", "hall"];

export function styleFor(workshop: Workshop): Style {
  const named = workshop.building as StyleKey | undefined;
  if (named && Object.hasOwn(STYLES, named)) return STYLES[named];
  if (workshop.inForge) return STYLES.forge;
  return STYLES[FREE_STYLES[hash(workshop.project) % FREE_STYLES.length]!];
}

/** Each tier is the same building bigger, in the prototype's steps. */
export const TIER_SCALE: Record<Tier, number> = { cabin: 0.64, house: 0.82, hall: 1 };
/** The roof shrinks less than the walls, so a Cabin's roof reads steep and a Hall's reads tall. */
const ROOF_SCALE: Record<Tier, number> = { cabin: 0.72, house: 0.85, hall: 1 };
/** A plot is sized for a Hall at this fraction of its style's footprint: any wider and a Hall brushes the lanes. */
const PLOT_FIT = 0.92;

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
  const w = style.w * k * PLOT_FIT;
  const d = style.d * k * PLOT_FIT;
  return { x: workshop.plot.x - w / 2, y: workshop.plot.y - d / 2, w, d, H: style.H * k, rh: style.rh * ROOF_SCALE[workshop.tier] };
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
export const FORGE_BODY: Footprint = { x: -10.2, y: -5.5, w: 5, d: 11, H: 58, rh: 34 };
/** The building plus the cobbles before its door, which run up to the Square. */
export const FORGE_YARD = { x0: FORGE_BODY.x - 0.4, x1: FORGE_BODY.x + FORGE_BODY.w + 2.4, y0: FORGE_BODY.y - 0.4, y1: FORGE_BODY.y + FORGE_BODY.d + 0.4 };
export const FORGE_DOOR = { x: FORGE_BODY.x + FORGE_BODY.w, y: FORGE_BODY.y + FORGE_BODY.d / 2 };
const FORGE_BAY_MAX = 2.6;

/** In slot order, the order the model hands out Forge plots in, so bays keep their order as tools arrive. */
export function forgeMembers(workshops: readonly Workshop[]): Workshop[] {
  return workshops.filter((w) => w.inForge).sort((a, b) => a.plot.y - b.plot.y || a.plot.x - b.plot.x);
}

export function forgeBay(index: number, count: number): { y0: number; y1: number } {
  const depth = Math.min(FORGE_BAY_MAX, FORGE_BODY.d / Math.max(count, 1));
  const start = FORGE_BODY.y + (FORGE_BODY.d - depth * count) / 2;
  return { y0: start + index * depth, y1: start + (index + 1) * depth };
}

export function forgeStandingSpot(index: number, count: number, person: number): { x: number; y: number } {
  const bay = forgeBay(index, count);
  const front = FORGE_DOOR.x + 0.8;
  return { x: front + Math.floor(person / 2) * 0.6 + (person % 2) * 0.3, y: (bay.y0 + bay.y1) / 2 - 0.3 + (person % 2) * 0.6 };
}

const LEAN_TO_HOME = FORGE_BODY.y + 2.6;

/** Off the door's frontage and between two bays' queues, so nobody stands inside the outdoor anvil. */
export function leanToAt(count: number): { x: number; y: number } {
  const queues = Array.from({ length: count }, (_, i) => [0, 1].map((p) => forgeStandingSpot(i, count, p).y)).flat();
  const edges = Array.from({ length: count }, (_, i) => forgeBay(i, count).y1);
  const clear = (y: number) => Math.abs(y - FORGE_DOOR.y) > 2.5 && queues.every((q) => Math.abs(q - y) > 0.55);
  const y = [LEAN_TO_HOME, ...edges].filter(clear).sort((a, b) => Math.abs(a - LEAN_TO_HOME) - Math.abs(b - LEAN_TO_HOME))[0] ?? LEAN_TO_HOME;
  return { x: FORGE_DOOR.x + 1.35, y };
}

export const OUTSKIRTS_HALF = 4;

const ISLAND_MARGIN = 10;
const MIN_ISLAND = 22;
const PLOT_HALF = 3;
const SOIL_DEPTH = 34;
const GATE_IN = 5;
const RIM_IN = 2.5;
const GATE_BEYOND_LANE = 2;

const chebyshev = (p: { x: number; y: number }) => Math.max(Math.abs(p.x), Math.abs(p.y));

/** A smaller island is shown at once: the ground is painted only to the new size. */
export function grownRadius(shown: number | undefined, target: number, seconds: number): number {
  if (shown === undefined || shown >= target) return target;
  const next = shown + (target - shown) * Math.min(1, seconds * 2.2);
  return target - next < 0.05 ? target : next;
}

/** Just big enough for what the village uses, so a small one is a clearing in the forest, not a meadow. */
export function islandRadius(village: Village): number {
  const rings = village.rings ?? 0;
  let reach = chebyshev(village.outskirts) + OUTSKIRTS_HALF;
  for (const w of village.workshops) reach = Math.max(reach, chebyshev(w.plot) + PLOT_HALF);
  for (const kind of ["grove", "outcrop", "pond"] as const) reach = Math.max(reach, chebyshev(overflowFor(kind, rings).at));
  // The gate sits on the diagonal, √2 further out than its corner offset.
  const gate = (bandRadius(rings) + GATE_BEYOND_LANE) * Math.SQRT1_2 + GATE_IN;
  return Math.max(MIN_ISLAND, Math.ceil(reach + ISLAND_MARGIN), Math.ceil(gate));
}

export function islandBounds(radius: number): Rect {
  const left = iso(-radius, radius);
  const right = iso(radius, -radius);
  return { minX: left[0], maxX: right[0], minY: iso(-radius, -radius)[1], maxY: iso(radius, radius)[1] + SOIL_DEPTH };
}

/** The gate stands on the avenue near the island's south corner, the corner nearest the camera. */
export function entrance(village: Village): { x: number; y: number } {
  const radius = islandRadius(village) - GATE_IN;
  return { x: radius, y: radius };
}

/** Where the avenue meets the rim, beyond the gate: arrivals start here and leavers end here. */
export function rimPoint(village: Village): { x: number; y: number } {
  const radius = islandRadius(village) - RIM_IN;
  return { x: radius, y: radius };
}

type Spot = { x: number; y: number };

export interface Gate {
  g: Spot;
  posts: [Spot, Spot];
  walls: [[Spot, Spot], [Spot, Spot]];
  lamps: [Spot, Spot];
}

/** Everything is placed along the line across the avenue, so the gate faces the camera square on. */
export function gateOf(village: Village): Gate {
  const g = entrance(village);
  const at = (k: number) => ({ x: g.x + Math.SQRT1_2 * k, y: g.y - Math.SQRT1_2 * k });
  return {
    g,
    posts: [at(-1.5), at(1.5)],
    walls: [
      [at(-1.85), at(-3.6)],
      [at(1.85), at(3.6)],
    ],
    lamps: [at(-4), at(4)],
  };
}

export function lanterns(village: Village): { x: number; y: number }[] {
  const posts: { x: number; y: number }[] = [];
  const c = SQUARE_HALF + 0.4;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    // The avenue runs the x = y diagonal, so the south corner steps off it instead of standing on the road.
    const off = sx === 1 && sy === 1 ? 0.6 : 0;
    posts.push({ x: sx * c + off, y: sy * c - off });
  }
  posts.push(...gateOf(village).lamps);
  for (const w of village.workshops) {
    if (w.inForge) continue;
    const f = footprintOf(w);
    posts.push({ x: w.plot.x + f.w / 2 + 0.6, y: w.plot.y + f.d / 2 + 0.3 });
  }
  if (village.workshops.some((w) => w.inForge)) {
    for (const y of [FORGE_YARD.y0 - 0.3, FORGE_YARD.y1 + 0.3]) posts.push({ x: FORGE_YARD.x1 - 0.3, y });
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
  const g = entrance(village);
  boxes.push({ x0: g.x - 4, y0: g.y - 4, x1: g.x + 4, y1: g.y + 4 });
  return boxes;
}
