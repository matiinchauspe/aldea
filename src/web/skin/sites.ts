import { overflowFor, pocketsFor, type Pocket } from "../../model/pockets";
import type { Village } from "../../model/village";
import type { Pier } from "./ambient";
import { noise } from "./colors";
import { footprintOf, FORGE_BODY, FORGE_YARD, islandRadius, keepClear, OUTSKIRTS_HALF, SQUARE_HALF } from "./layout";
import { roadsOf, strokesOf, type Spot } from "./roads";

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Trails are left out: each one ends at its own site, and is trimmed at the shore instead. */
const ROAD_PAD = { avenue: 0.7, lane: 0.38, footpath: 0.3 };
const BUILDING_PAD = 0.3;
const SEARCH_STEP = 0.25;
const SEARCH = { band: 1.5, overflow: 2 };

export interface Obstacles {
  segments: [Spot, Spot, number][];
  boxes: Box[];
  island: number;
  pockets: Pocket[];
}

export function obstaclesOf(village: Village): Obstacles {
  const net = roadsOf(village);
  const segments: [Spot, Spot, number][] = [];
  const line = (l: readonly Spot[], pad: number) => {
    for (let i = 1; i < l.length; i++) segments.push([l[i - 1]!, l[i]!, pad]);
  };
  line(net.avenue, ROAD_PAD.avenue);
  for (const l of net.lanes) line(l, ROAD_PAD.lane);
  for (const [a, b] of net.footpaths) line([a, b], ROAD_PAD.footpath);
  const boxes: Box[] = [{ x0: -SQUARE_HALF - 2, y0: -SQUARE_HALF - 2, x1: SQUARE_HALF + 2, y1: SQUARE_HALF + 2 }];
  for (const w of village.workshops) {
    if (w.inForge) continue;
    const f = footprintOf(w);
    boxes.push({ x0: f.x - BUILDING_PAD, y0: f.y - BUILDING_PAD, x1: f.x + f.w + BUILDING_PAD, y1: f.y + f.d + BUILDING_PAD });
  }
  const o = village.outskirts;
  boxes.push({ x0: o.x - OUTSKIRTS_HALF - 1, y0: o.y - OUTSKIRTS_HALF - 1, x1: o.x + OUTSKIRTS_HALF + 1, y1: o.y + OUTSKIRTS_HALF + 1 });
  if (village.workshops.some((w) => w.inForge)) {
    boxes.push({ x0: FORGE_BODY.x, y0: FORGE_BODY.y, x1: FORGE_BODY.x + FORGE_BODY.w, y1: FORGE_BODY.y + FORGE_BODY.d });
    boxes.push({ x0: FORGE_YARD.x0 - 1, y0: FORGE_YARD.y0 - 1, x1: FORGE_YARD.x1 + 1, y1: FORGE_YARD.y1 + 1 });
  }
  return { segments, boxes, island: islandRadius(village), pockets: allPockets(village) };
}

export const allPockets = (village: Village): Pocket[] => [
  ...pocketsFor(village.rings),
  overflowFor("grove", village.rings),
  overflowFor("outcrop", village.rings),
  overflowFor("pond", village.rings),
];

export function segmentGap(p: Spot, a: Spot, b: Spot): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Negative inside the box, so a centre inside a building never wins the search. */
export function boxGap(p: Spot, b: Box): number {
  const dx = Math.max(b.x0 - p.x, 0, p.x - b.x1);
  const dy = Math.max(b.y0 - p.y, 0, p.y - b.y1);
  if (dx === 0 && dy === 0) return -Math.min(p.x - b.x0, b.x1 - p.x, p.y - b.y0, b.y1 - p.y);
  return Math.hypot(dx, dy);
}

/** The radius of the clear disc around `p`; a site shares the gap to a neighbouring pocket half and half. */
export function roomAt(p: Spot, obstacles: Obstacles, self: Pocket): number {
  let room = obstacles.island - Math.max(Math.abs(p.x), Math.abs(p.y)) - 1;
  for (const b of obstacles.boxes) room = Math.min(room, boxGap(p, b));
  for (const q of obstacles.pockets) {
    if (q.id !== self.id) room = Math.min(room, Math.hypot(q.at.x - p.x, q.at.y - p.y) / 2);
  }
  for (const [a, b, pad] of obstacles.segments) {
    if (Math.abs(a.x - p.x) > room + pad + 4 && Math.abs(b.x - p.x) > room + pad + 4 && Math.sign(a.x - p.x) === Math.sign(b.x - p.x)) continue;
    if (Math.abs(a.y - p.y) > room + pad + 4 && Math.abs(b.y - p.y) > room + pad + 4 && Math.sign(a.y - p.y) === Math.sign(b.y - p.y)) continue;
    room = Math.min(room, segmentGap(p, a, b) - pad);
  }
  return room;
}

/** The roomiest point near the pocket, nearer winning a tie so a site never drifts for nothing. */
export function centreOf(pocket: Pocket, obstacles: Obstacles): { at: Spot; room: number } {
  const reach = pocket.id.startsWith("edge.") ? SEARCH.overflow : SEARCH.band;
  let best = { at: pocket.at, room: roomAt(pocket.at, obstacles, pocket) };
  const n = Math.round(reach / SEARCH_STEP);
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      if (Math.hypot(i, j) > n || (i === 0 && j === 0)) continue;
      const at = { x: pocket.at.x + i * SEARCH_STEP, y: pocket.at.y + j * SEARCH_STEP };
      const room = roomAt(at, obstacles, pocket);
      if (room > best.room + 1e-6) best = { at, room };
    }
  }
  return best;
}

export interface WorkSpot {
  at: Spot;
  look: Spot;
}

/** `h` in pixels, like a building's wall. */
export interface Block {
  x: number;
  y: number;
  w: number;
  d: number;
  h: number;
}

interface SiteBase {
  pocket: Pocket;
  at: Spot;
  big: boolean;
  /** Nothing of the site reaches past this radius, so it is the disc everything else keeps off. */
  reach: number;
  spots: WorkSpot[];
}

export interface Lake extends SiteBase {
  kind: "lake";
  /** The mean water radius; `shoreAt` bends it. */
  r: number;
  sand: number;
  piers: Pier[];
}

export interface Quarry extends SiteBase {
  kind: "quarry";
  r: number;
  chunks: Block[];
  boulders: Block[];
  /** The opening is cut in its +y face, which faces the camera. */
  mine: Block;
}

export type Site = Lake | Quarry;

export const SHORE_AMP = 0.15;
const LAKE = { band: { target: 1.5, sand: 0.32 }, overflow: { target: 3, sand: 0.5 } };
const QUARRY = { band: 2.2, overflow: 3.6 };
const PIER_HALF = 0.25;
const PIER_CLEARANCE = 0.7;
const PIER_MID_CLEARANCE = 0.4;
/** Camera-near first, so the pier a band pond gets is the one in view. */
const PIER_AXES: readonly Spot[] = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
/** Rock piles up on the side away from the camera, so it never hides the floor or the people at it. */
const FAR: Spot = { x: -Math.SQRT1_2, y: -Math.SQRT1_2 };
const ALONG: Spot = { x: Math.SQRT1_2, y: -Math.SQRT1_2 };

const seedOf = (p: Pocket) => Math.round(p.at.x * 31 + p.at.y * 17);

/** A sum of two slow waves scaled into [-1, 1], so the shore bulges and bays without a crease. */
export function shoreAt(lake: Lake, angle: number): number {
  const seed = seedOf(lake.pocket);
  const wave = 0.6 * Math.sin(2 * angle + noise(seed) * 6.28) + 0.4 * Math.sin(3 * angle + noise(seed + 1) * 6.28);
  return lake.r * (1 + SHORE_AMP * wave);
}

export const inWater = (lake: Lake, p: Spot) => Math.hypot(p.x - lake.at.x, p.y - lake.at.y) < shoreAt(lake, Math.atan2(p.y - lake.at.y, p.x - lake.at.x));
export const inBlock = (b: Block, p: Spot, pad = 0) => p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.y - pad && p.y < b.y + b.d + pad;

function lakeAt(pocket: Pocket, at: Spot, room: number, roads: readonly [Spot, Spot, number][], clear: readonly Box[]): Lake {
  const big = pocket.id.startsWith("edge.");
  const size = big ? LAKE.overflow : LAKE.band;
  const sand = Math.min(size.sand, Math.max(0.1, room * 0.25));
  const r = Math.max(0.3, Math.min(size.target, (room - sand) / (1 + SHORE_AMP)));
  const lake: Lake = { kind: "lake", pocket, at, big, r, sand, reach: r * (1 + SHORE_AMP) + sand, spots: [], piers: [] };
  const pierSpots: WorkSpot[] = [];
  const pierAngles: number[] = [];
  for (const axis of PIER_AXES) {
    if (lake.piers.length >= (big ? 3 : 1)) break;
    const angle = Math.atan2(axis.y, axis.x);
    const outer = shoreAt(lake, angle) + sand * 0.8;
    const inner = big ? Math.max(0.4, outer - 3) : r * 0.3;
    const cells: Spot[] = [];
    for (let d = inner; d <= outer + 1e-6; d += 0.1) {
      for (const side of [-PIER_HALF, 0, PIER_HALF]) cells.push({ x: at.x + axis.x * d - axis.y * side, y: at.y + axis.y * d + axis.x * side });
    }
    const mid = { x: at.x + (axis.x * (inner + outer)) / 2, y: at.y + (axis.y * (inner + outer)) / 2 };
    const near = (p: Spot, pad: number) => roads.some(([a, b, half]) => segmentGap(p, a, b) < Math.max(pad, half));
    if (near(mid, PIER_MID_CLEARANCE) || cells.some((c) => !inWater(lake, c) && near(c, PIER_CLEARANCE))) continue;
    if (cells.some((c) => clear.some((b) => c.x > b.x0 && c.x < b.x1 && c.y > b.y0 && c.y < b.y1))) continue;
    const a = { x: at.x + axis.x * inner, y: at.y + axis.y * inner };
    const b = { x: at.x + axis.x * outer, y: at.y + axis.y * outer };
    lake.piers.push({
      x0: Math.min(a.x, b.x) - Math.abs(axis.y) * PIER_HALF,
      x1: Math.max(a.x, b.x) + Math.abs(axis.y) * PIER_HALF,
      y0: Math.min(a.y, b.y) - Math.abs(axis.x) * PIER_HALF,
      y1: Math.max(a.y, b.y) + Math.abs(axis.x) * PIER_HALF,
      long: big,
    });
    pierAngles.push(angle);
    const side = { x: -axis.y, y: axis.x };
    const stops = big ? [0, 1, 2].map((k) => outer - 1.15 - k * Math.min(0.75, (outer - 1.15 - inner - 0.2) / 2)) : [inner + 0.15];
    stops.forEach((d, i) => {
      const s = i % 2 ? 1 : -1;
      const p = { x: at.x + axis.x * d, y: at.y + axis.y * d };
      pierSpots.push({ at: p, look: { x: p.x + side.x * 1.1 * s, y: p.y + side.y * 1.1 * s } });
    });
  }
  const shore: WorkSpot[] = [];
  for (const da of [0, 0.9, -0.9, 1.8, -1.8, Math.PI, 2.6, -2.6]) {
    if (shore.length + pierSpots.length >= (big ? 13 : 6)) break;
    const angle = Math.PI / 4 + da;
    if (pierAngles.some((a) => Math.abs(Math.atan2(Math.sin(angle - a), Math.cos(angle - a))) < 0.45)) continue;
    const edge = shoreAt(lake, angle);
    const stand = edge + Math.min(0.4, sand * 0.75);
    const look = Math.max(0, edge - 0.8);
    shore.push({
      at: { x: at.x + Math.cos(angle) * stand, y: at.y + Math.sin(angle) * stand },
      look: { x: at.x + Math.cos(angle) * look, y: at.y + Math.sin(angle) * look },
    });
  }
  lake.spots = [...pierSpots, ...shore];
  return lake;
}

function quarryAt(pocket: Pocket, at: Spot, room: number): Quarry {
  const big = pocket.id.startsWith("edge.");
  const r = Math.max(0.3, Math.min(big ? QUARRY.overflow : QUARRY.band, room - 0.05));
  const seed = seedOf(pocket);
  const local = (a: number, b: number): Spot => ({ x: at.x + (FAR.x * a + ALONG.x * b) * r, y: at.y + (FAR.y * a + ALONG.y * b) * r });
  const block = (c: Spot, w: number, d: number, h: number): Block => ({ x: c.x - w / 2, y: c.y - d / 2, w, d, h });
  const scale = Math.min(1, r / 2.4);
  const mineSize = 1.25 * scale + 0.25;
  const mine = block(local(0.42, -0.42), mineSize, mineSize, 34 + 30 * scale);
  const count = big ? 6 : Math.max(2, Math.round(r * 1.8));
  const chunks: Block[] = [];
  for (let i = 0; i < count; i++) {
    const b = -0.05 + (0.62 * i) / Math.max(1, count - 1);
    const a = 0.5 + (noise(seed + i * 3) - 0.5) * 0.12;
    const w = (0.55 + noise(seed + i) * 0.3) * Math.max(0.55, scale);
    const d = w + noise(seed + i + 7) * 0.4 * scale;
    chunks.push(block(local(a, b), w, d, (26 + noise(seed + i * 2.3) * 34) * (0.6 + 0.4 * scale)));
  }
  chunks.sort((p, q) => p.x + p.y - (q.x + q.y));
  const boulders: Block[] = [];
  const nb = big ? 4 : 2;
  for (let i = 0; i < nb; i++) {
    const b = -0.45 + (0.9 * i) / (nb - 1);
    const size = 0.55 * Math.max(0.6, scale);
    boulders.push(block(local(-0.02, b), size, size * 0.85, 11));
  }
  for (const b of [mine, ...chunks, ...boulders]) fitInside(b, at, r * 0.97);
  const toward = (target: Block, gap: number): WorkSpot => {
    const c = { x: target.x + target.w / 2, y: target.y + target.d / 2 };
    const half = Math.max(target.w, target.d) / 2;
    return { at: { x: c.x - FAR.x * (half + gap), y: c.y - FAR.y * (half + gap) }, look: c };
  };
  const mouth: WorkSpot = { at: { x: mine.x + mine.w / 2, y: mine.y + mine.d + 0.35 }, look: { x: mine.x + mine.w / 2, y: mine.y + mine.d } };
  const rock = [mine, ...chunks, ...boulders];
  const clear = (w: WorkSpot) => !rock.some((b) => inBlock(b, w.at, 0.12));
  const spots = [...boulders.map((b) => toward(b, 0.3)), mouth, ...chunks.slice(1).map((c) => toward(c, 0.3))].filter(clear);
  for (let k = 0; spots.length < (big ? 11 : 6) && k < 12; k++) {
    const angle = Math.PI / 4 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.55;
    const stand = { at: { x: at.x + Math.cos(angle) * r * 0.72, y: at.y + Math.sin(angle) * r * 0.72 }, look: local(0.5, 0.2) };
    if (clear(stand)) spots.push(stand);
  }
  return { kind: "quarry", pocket, at, big, r, reach: r, chunks, boulders, mine, spots };
}

/** Pulls a block in toward the centre, shrinking it a little each step, until every corner is on the floor. */
function fitInside(b: Block, at: Spot, r: number) {
  for (let i = 0; i < 20; i++) {
    const far = Math.max(...[[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.d], [b.x + b.w, b.y + b.d]].map(([x, y]) => Math.hypot(x! - at.x, y! - at.y)));
    if (far <= r) return;
    const cx = at.x + (b.x + b.w / 2 - at.x) * 0.9;
    const cy = at.y + (b.y + b.d / 2 - at.y) * 0.9;
    b.w *= 0.92;
    b.d *= 0.92;
    b.x = cx - b.w / 2;
    b.y = cy - b.d / 2;
  }
}

/** Past a site's own spots an overflow crowd stands in widening rings on the near side, never in the water or the rock. */
export function spotAt(site: Site, n: number): WorkSpot {
  if (n < site.spots.length) return site.spots[n]!;
  if (!site.big) {
    const base = site.spots[n % site.spots.length]!;
    const k = Math.floor(n / site.spots.length);
    return { at: { x: base.at.x + 0.3 * k, y: base.at.y + 0.3 * k }, look: base.look };
  }
  const extra = n - site.spots.length;
  const ring = Math.floor(extra / 9);
  const angle = Math.PI / 4 + ((extra % 9) - 4) * 0.35;
  const radius = site.reach + 0.6 + ring * 0.7;
  return { at: { x: site.at.x + Math.cos(angle) * radius, y: site.at.y + Math.sin(angle) * radius }, look: site.at };
}

const cache = new WeakMap<Village, Map<string, Site>>();

export function sitesOf(village: Village): Map<string, Site> {
  let sites = cache.get(village);
  if (sites) return sites;
  sites = new Map();
  const ob = obstaclesOf(village);
  const roads = strokesOf(village).map(([a, b, pad]): [Spot, Spot, number] => [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }, pad]);
  const clear = keepClear(village);
  for (const pocket of ob.pockets) {
    if (pocket.kind === "grove") continue;
    const { at, room } = centreOf(pocket, ob);
    sites.set(pocket.id, pocket.kind === "pond" ? lakeAt(pocket, at, room, roads, clear) : quarryAt(pocket, at, room));
  }
  cache.set(village, sites);
  return sites;
}

export const piersOf = (village: Village): Pier[] => [...sitesOf(village).values()].flatMap((s) => (s.kind === "lake" ? s.piers : []));
