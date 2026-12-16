import { marketBox, marketsFor, sitesInUse, type Pocket } from "../../model/pockets";
import type { Work } from "../../model/gathering";
import { stateOf } from "../../model/states";
import type { Apprentice, Village, Workshop } from "../../model/village";
import type { Pier } from "./ambient";
import type { Pt } from "./iso";
import { noise } from "./colors";
import { footprintOf, FORGE_BODY, keepClear, scaffoldSpot, standingSpot } from "./layout";
import { type Keep } from "./props";
import { roadsOf, signpostsOf, strokesOf, type Roads, type Spot } from "./roads";
import { HOLD, REST, STAND } from "./walks";

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The outskirts leave space round every site; an extra sits alone, so it may spread its long piers. */
const ROOM = { fixed: 2.9, extra: 3.2 };

export const allPockets = (village: Village): Pocket[] => sitesInUse(village.world, village.apprentices.flatMap((a) => (a.work ? [a.work.site] : [])));

/** Fireflies gather at every site; an extra site, further out and alone, draws a bigger swarm. */
export function fireflySites(village: Village): { pockets: Pt[]; overflows: Pt[] } {
  const all = allPockets(village);
  const pt = (p: Pocket): Pt => [p.at.x, p.at.y];
  return { pockets: all.filter((p) => !p.id.startsWith("extra.")).map(pt), overflows: all.filter((p) => p.id.startsWith("extra.")).map(pt) };
}

export function segmentGap(p: Spot, a: Spot, b: Spot): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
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

export interface Game {
  at: Spot;
  /** A unit vector. */
  face: Spot;
}

/** A meadow: nothing on it stands in the way, so a walker crosses it straight. */
export interface Ground extends SiteBase {
  kind: "hunting";
  r: number;
  game: Game[];
}

export type Site = Lake | Quarry | Ground;

export const SHORE_AMP = 0.15;
const MIN_SITE = 0.15;
const LAKE = { target: 3, sand: 0.5 };
const QUARRY = 3.6;
const GROUND = 2.6;
const PIER_HALF = 0.25;
const PIER_CLEARANCE = 0.7;
const PIER_MID_CLEARANCE = 0.4;
/** Camera-near first, so the pier a lake gets is the one in view. */
const PIER_AXES: readonly Spot[] = [{ x: 0, y: 1 }, { x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
/** Rock piles up on the side away from the camera, so it never hides the floor or the people at it. */
const FAR: Spot = { x: -Math.SQRT1_2, y: -Math.SQRT1_2 };
const ALONG: Spot = { x: Math.SQRT1_2, y: -Math.SQRT1_2 };

const seedOf = (p: Pocket) => Math.round(p.at.x * 31 + p.at.y * 17);

/** Scaled into [-1, 1] so the shore bulges and bays without a crease. */
export function shoreAt(lake: Lake, angle: number): number {
  const seed = seedOf(lake.pocket);
  const wave = 0.6 * Math.sin(2 * angle + noise(seed) * 6.28) + 0.4 * Math.sin(3 * angle + noise(seed + 1) * 6.28);
  return lake.r * (1 + SHORE_AMP * wave);
}

export const inWater = (lake: Lake, p: Spot) => Math.hypot(p.x - lake.at.x, p.y - lake.at.y) < shoreAt(lake, Math.atan2(p.y - lake.at.y, p.x - lake.at.x));
export const inBlock = (b: Block, p: Spot, pad = 0) => p.x > b.x - pad && p.x < b.x + b.w + pad && p.y > b.y - pad && p.y < b.y + b.d + pad;

function lakeAt(pocket: Pocket, at: Spot, room: number, roads: readonly [Spot, Spot, number][], clear: readonly Box[]): Lake {
  const big = pocket.id.startsWith("extra.");
  const sand = Math.min(LAKE.sand, room * 0.25);
  const r = Math.max(MIN_SITE, Math.min(LAKE.target, (room - sand) / (1 + SHORE_AMP)));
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
    if (shore.length + pierSpots.length >= Math.max(pocket.spots, big ? 13 : 6)) break;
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
  const big = pocket.id.startsWith("extra.");
  const r = Math.max(MIN_SITE, Math.min(QUARRY, room - 0.05));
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
  for (let k = 0; spots.length < Math.max(pocket.spots, big ? 11 : 6) && k < 12; k++) {
    const angle = Math.PI / 4 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.55;
    const stand = { at: { x: at.x + Math.cos(angle) * r * 0.72, y: at.y + Math.sin(angle) * r * 0.72 }, look: local(0.5, 0.2) };
    if (clear(stand)) spots.push(stand);
  }
  const quarry: Quarry = { kind: "quarry", pocket, at, big, r, reach: r, chunks, boulders, mine, spots };
  quarry.spots = spots.filter((w) => doorTo(quarry, w.at, r + 0.1) !== undefined);
  return quarry;
}

function groundAt(pocket: Pocket, at: Spot, room: number): Ground {
  const big = pocket.id.startsWith("extra.");
  const r = Math.max(MIN_SITE, Math.min(GROUND, room - 0.05));
  const seed = seedOf(pocket);
  const herd = big ? 6 : 3;
  const game = Array.from({ length: herd }, (_, i): Game => {
    const a = (i / herd) * Math.PI * 2 + noise(seed + i) * 1.2;
    const d = r * (0.15 + 0.35 * noise(seed + i * 2.3));
    const look = noise(seed + i * 4.1) * Math.PI * 2;
    return { at: { x: at.x + Math.cos(a) * d, y: at.y + Math.sin(a) * d }, face: { x: Math.cos(look), y: Math.sin(look) } };
  });
  const count = Math.max(pocket.spots, big ? 10 : 6);
  // Camera side first, so the hunters in view are the ones a small ground puts to work.
  const spots = Array.from({ length: count }, (_, k): WorkSpot => {
    const angle = Math.PI / 4 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((Math.PI * 2) / count);
    const stand = { x: at.x + Math.cos(angle) * r * 0.85, y: at.y + Math.sin(angle) * r * 0.85 };
    return { at: stand, look: at };
  });
  return { kind: "hunting", pocket, at, big, r, reach: r, game, spots };
}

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

/** Past a site's own spots a crowd stands in widening rings on the near side, never in the water or the rock. */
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
let last: { key: string; sites: Map<string, Site> } | undefined;

/** The server sends a fresh village on every update, so an unchanged layout keeps its sites. */
const layoutKey = (v: Village) => `|${v.workshops.map((w) => `${w.project},${w.plot.x},${w.plot.y},${w.tier},${w.inForge}`).join(";")}|${allPockets(v).map((p) => p.id).join(",")}`;

export function sitesOf(village: Village): Map<string, Site> {
  let sites = cache.get(village);
  if (sites) return sites;
  const key = layoutKey(village);
  if (last?.key === key) {
    cache.set(village, last.sites);
    return last.sites;
  }
  sites = new Map();
  const roads = strokesOf(village).map(([a, b, pad]): [Spot, Spot, number] => [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }, pad]);
  const clear = keepClear(village);
  for (const pocket of allPockets(village)) {
    const room = pocket.id.startsWith("extra.") ? ROOM.extra : ROOM.fixed;
    if (pocket.kind === "lake") sites.set(pocket.id, lakeAt(pocket, pocket.at, room, roads, clear));
    else if (pocket.kind === "quarry" || pocket.kind === "gold") sites.set(pocket.id, quarryAt(pocket, pocket.at, room));
    else if (pocket.kind === "hunting") sites.set(pocket.id, groundAt(pocket, pocket.at, room));
  }
  cache.set(village, sites);
  last = { key, sites };
  return sites;
}

export const piersOf = (village: Village): Pier[] => [...sitesOf(village).values()].flatMap((s) => (s.kind === "lake" ? s.piers : []));

/** Where a trail from `a` toward `b` leaves its site's reach; undefined when it never does. */
export function trailStart(a: Spot, b: Spot, sites: Map<string, Site>): Spot | undefined {
  const site = [...sites.values()].find((s) => s.pocket.at.x === a.x && s.pocket.at.y === a.y);
  if (!site) return a;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const fx = a.x - site.at.x;
  const fy = a.y - site.at.y;
  const qa = dx * dx + dy * dy;
  const qb = 2 * (fx * dx + fy * dy);
  const qc = fx * fx + fy * fy - site.reach * site.reach;
  const disc = qb * qb - 4 * qa * qc;
  if (qa === 0 || disc < 0) return qc > 0 ? a : undefined;
  const t = (-qb + Math.sqrt(disc)) / (2 * qa);
  if (t <= 0) return a;
  if (t >= 1) return undefined;
  return { x: a.x + dx * t, y: a.y + dy * t };
}

const ARC_STEP = 0.4;

const onPier = (lake: Lake, p: Spot) => lake.piers.some((q) => p.x >= q.x0 && p.x <= q.x1 && p.y >= q.y0 && p.y <= q.y1);

function blocks(site: Site, a: Spot, b: Spot): boolean {
  if (site.kind === "hunting") return false;
  const steps = Math.max(24, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.1));
  for (let k = 0; k <= steps; k++) {
    const p = { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps };
    if (site.kind === "lake" ? inWater(site, p) && !onPier(site, p) : [site.mine, ...site.chunks, ...site.boulders].some((r) => inBlock(r, p, 0.05))) return true;
  }
  return false;
}

/** The rim angle a straight line in to `p` can come from without touching water or rock, nearest its own bearing first. */
function doorTo(site: Site, p: Spot, rim: number): number | undefined {
  const own = Math.atan2(p.y - site.at.y, p.x - site.at.x);
  if (Math.hypot(p.x - site.at.x, p.y - site.at.y) >= rim) return own;
  for (let k = 0; k <= 10; k++) {
    for (const angle of k === 0 ? [own] : [own + k * 0.3, own - k * 0.3]) {
      const door = { x: site.at.x + Math.cos(angle) * rim, y: site.at.y + Math.sin(angle) * rim };
      if (!blocks(site, door, p)) return angle;
    }
  }
  return undefined;
}

function skirt(site: Site, a: Spot, b: Spot): Spot[] {
  const rim = site.reach + 0.1;
  const from = doorTo(site, a, rim) ?? Math.atan2(a.y - site.at.y, a.x - site.at.x);
  const to = doorTo(site, b, rim) ?? Math.atan2(b.y - site.at.y, b.x - site.at.x);
  const turn = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  const steps = Math.max(1, Math.ceil((Math.abs(turn) * rim) / ARC_STEP));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + (turn * i) / steps;
    return { x: site.at.x + Math.cos(angle) * rim, y: site.at.y + Math.sin(angle) * rim };
  });
}

export const legBetween = (site: Site, a: Spot, b: Spot): Spot[] => (blocks(site, a, b) ? skirt(site, a, b) : []);

const routes = new WeakMap<Village, Roads["route"]>();

/** A lake's or quarry's own node sits in water or rock, so it is dropped. */
export function routeOf(village: Village): Roads["route"] {
  let route = routes.get(village);
  if (route) return route;
  const sites = [...sitesOf(village).values()];
  const road = roadsOf(village).route;
  route = (from, to) => {
    const raw = road(from, to);
    const path = raw.filter((p, i) => i === 0 || i === raw.length - 1 || !sites.some((s) => s.kind !== "hunting" && s.pocket.at.x === p.x && s.pocket.at.y === p.y));
    const out: Spot[] = [path[0]!];
    for (let i = 1; i < path.length; i++) {
      const a = out[out.length - 1]!;
      const b = path[i]!;
      const site = sites.find((s) => segmentGap(s.at, a, b) < s.reach && blocks(s, a, b));
      if (site) out.push(...skirt(site, a, b));
      out.push(b);
    }
    return out;
  };
  routes.set(village, route);
  return route;
}

export function workSpot(work: Work, workshop: Workshop | undefined, village: Village): { x: number; y: number } | undefined {
  const site = sitesOf(village).get(work.site);
  if (site) return spotAt(site, work.n).at;
  if (work.at) return work.at;
  return workshop ? scaffoldSpot(workshop, work.n) : undefined;
}

export interface Placed {
  at: Spot;
  key: string;
}

export interface Before {
  was?: Placed;
  here?: Spot;
  /** A function, so a village with no one stalled never looks for trees. */
  trees?: () => readonly Spot[];
  taken?: Spot[];
}

export const REST_REACH = 3;
/** On the camera's side of the trunk, so the canopy hangs over the sitter instead of hiding it. */
const UNDER = 0.3;

export const seatUnder = (tree: Spot): Spot => ({ x: tree.x + UNDER, y: tree.y + UNDER });

export function restAt(from: Spot, trees: readonly Spot[], taken: readonly Spot[] = []): Spot {
  let best: Spot | undefined;
  let reach = REST_REACH;
  for (const tree of trees) {
    const d = Math.hypot(tree.x - from.x, tree.y - from.y);
    if (d > reach) continue;
    const seat = seatUnder(tree);
    if (taken.some((t) => Math.hypot(t.x - seat.x, t.y - seat.y) < 0.5)) continue;
    best = seat;
    reach = d;
  }
  return best ?? from;
}

/** Waiting and stalled apprentices do not go to their work: its site may lie far out of the village. */
export function destinationOf(
  village: Village,
  apprentice: Apprentice,
  standing: { x: number; y: number },
  now: Date,
  workshops: ReadonlyMap<string, Workshop>,
  before: Before = {},
): Placed {
  const state = stateOf(apprentice, village, now);
  const work = apprentice.work;
  const spot = work && workSpot(work, workshops.get(apprentice.project), village);
  const { was, here } = before;
  if (state === "waiting") return was?.key === HOLD ? was : { at: here ?? spot ?? standing, key: HOLD };
  if (state === "stalled") {
    if (was?.key === REST) return was;
    const from = was?.key === HOLD ? was.at : (here ?? spot ?? standing);
    const at = restAt(from, before.trees?.() ?? [], before.taken);
    before.taken?.push(at);
    return { at, key: REST };
  }
  return state === "working" && spot ? { at: spot, key: `${work!.site}#${work!.n}` } : { at: standing, key: STAND };
}

/** Strokes plus every standing spot and site as a zero-length stroke, and each building body, for yard props to keep off. */
export function keepOffOf(village: Village): Keep {
  const { strokes: ground, bodies } = groundKeepOff(village);
  const strokes = [...ground];
  for (const site of sitesOf(village).values()) strokes.push([[site.at.x, site.at.y], [site.at.x, site.at.y], site.reach]);
  return { strokes, bodies };
}

function groundKeepOff(village: Village): Keep {
  const strokes = strokesOf(village);
  const bodies = [];
  for (const w of village.workshops) {
    if (w.inForge) continue;
    const f = footprintOf(w);
    bodies.push({ x0: f.x, y0: f.y, x1: f.x + f.w, y1: f.y + f.d });
    for (let i = 0; i < 6; i++) {
      const s = standingSpot(w, i);
      strokes.push([[s.x, s.y], [s.x, s.y], 0.35]);
    }
  }
  for (const s of signpostsOf(village)) strokes.push([[s.x, s.y], [s.x, s.y], 0.35]);
  if (village.workshops.some((w) => w.inForge)) bodies.push({ x0: FORGE_BODY.x, y0: FORGE_BODY.y, x1: FORGE_BODY.x + FORGE_BODY.w, y1: FORGE_BODY.y + FORGE_BODY.d });
  for (const m of marketsFor(village.world)) bodies.push(marketBox(m));
  return { strokes, bodies };
}
