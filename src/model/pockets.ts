import type { Activity } from "./activity";
import { bandRadius, FORGE_BOX, inForgeBox, onAvenue, outskirtsAt, PLOT_BOX, polar, scatterPlots, seeded, type Plot } from "./scatter";

export type Resource = "grove" | "forest" | "quarry" | "lake" | "gold" | "hunting";

export interface Pocket {
  id: string;
  kind: Resource;
  at: Plot;
  spots: number;
}

export const SPOTS: Record<Resource, number> = { grove: 2, forest: 4, quarry: 6, lake: 6, gold: 4, hunting: 4 };

export function kindOfSite(site: string): Resource | undefined {
  const kind = site.startsWith("f.") ? "grove" : site.split(".")[site.startsWith("extra.") ? 1 : 0]!;
  return Object.hasOwn(SPOTS, kind) ? (kind as Resource) : undefined;
}

const DOOR_OFFSET = 2.4;
export const doorOf = (plot: Plot): Plot => ({ x: plot.x, y: plot.y + DOOR_OFFSET });

/** The Forge's front door, where its members measure from: every member shares one building. */
export const FORGE_DOOR: Plot = { x: -5.2, y: 0 };

/** One grove per band: any more and the readers never leave the houses for the forest. */
const GROVE_IN = 3.2;
/** Keeps groves inside the last band's edge so sites beyond it keep their room. */
const GROVE_SPAN = GROVE_IN + 1.8;
/** The footprint of the largest building plus the grove's own radius. */
const KEEP_OFF = { x: PLOT_BOX.x + 0.3, y: PLOT_BOX.y + 0.3 };
const GROVE_APART = 6;
const GROVE_THROWS = 600;
const AVENUE_HALF_WIDTH = 1.8;
const FORGE_MARGIN = 0.8;

/** Past the outermost band: far enough that a lake's shore and a quarry's rock clear the last houses' yards. */
const SITE_BEYOND = 5.5;
const FOREST_BEYOND = 10.5;
const EXTRA_BEYOND = 18;
const EXTRA_LAYER = 7;
const SITE_ARC = 10;
const FOREST_ARC = 8;
/** What a site keeps clear of the avenue, the Forge and its neighbours: its own reach plus a margin. */
const SITE_ROOM = 3.2;
const OUTSKIRTS_CLEAR = 10;
const SITE_GAP = 7;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const EXTRA_KINDS = ["forest", "quarry", "lake"] as const;
type ExtraKind = (typeof EXTRA_KINDS)[number] | "gold" | "hunting";

const platesAround = (band: number): Plot[] => [band - 2, band - 1, band, band + 1].flatMap((b) => (b < 0 ? [] : scatterPlots(b)));

function groveBlocked(at: Plot, band: number): boolean {
  if (inForgeBox(at, FORGE_MARGIN)) return true;
  if (onAvenue(at, AVENUE_HALF_WIDTH)) return true;
  return platesAround(band).some((plot) => Math.abs(at.x - plot.x) < KEEP_OFF.x && Math.abs(at.y - plot.y) < KEEP_OFF.y);
}

function siteBlocked(at: Plot, world: number): boolean {
  if (at.x > 0 && Math.abs(at.x - at.y) / Math.SQRT2 < AVENUE_HALF_WIDTH + SITE_ROOM) return true;
  const camp = outskirtsAt(world);
  if (Math.hypot(at.x - camp.x, at.y - camp.y) < OUTSKIRTS_CLEAR) return true;
  return at.x > FORGE_BOX.x0 - SITE_ROOM && at.x < FORGE_BOX.x1 + SITE_ROOM && at.y > FORGE_BOX.y0 - SITE_ROOM && at.y < FORGE_BOX.y1 + SITE_ROOM;
}

/** Beside the Forge, never behind it: one depth key would paint the grove over its roof. */
const FORGE_GROVES: Pocket[] = [
  { id: "f.0", kind: "grove", at: { x: -9, y: -7.6 }, spots: SPOTS.grove },
  { id: "f.3", kind: "grove", at: { x: -9, y: 7.6 }, spots: SPOTS.grove },
];

const groveCache = new Map<number, Pocket | null>();

/** Never depends on how large the world is. */
export function groveOf(band: number): Pocket | undefined {
  const cached = groveCache.get(band);
  if (cached !== undefined) return cached ?? undefined;
  const rnd = seeded(band * 7919 + 17);
  const before = Array.from({ length: band - 1 }, (_, i) => groveOf(i + 1)).filter((g): g is Pocket => g !== undefined);
  const peers = [...before, ...FORGE_GROVES];
  for (let t = 0; t < GROVE_THROWS; t++) {
    const widen = 1 + (0.4 * t) / GROVE_THROWS;
    const at = polar(bandRadius(band) + (rnd() * GROVE_SPAN - GROVE_IN) * widen, rnd() * 2 * Math.PI);
    if (groveBlocked(at, band) || peers.some((g) => Math.hypot(g.at.x - at.x, g.at.y - at.y) < GROVE_APART)) continue;
    const grove: Pocket = { id: `grove.${band}.0`, kind: "grove", at, spots: SPOTS.grove };
    groveCache.set(band, grove);
    return grove;
  }
  groveCache.set(band, null);
  return undefined;
}

function groves(world: number): Pocket[] {
  return Array.from({ length: world }, (_, i) => groveOf(i + 1)).filter((g): g is Pocket => g !== undefined);
}

export interface Market {
  id: string;
  at: Plot;
}

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const MARKET_BODY = { w: 3.4, d: 2.2 };
export const MARKET_SPOTS = 8;
const SPOT_ROWS = [
  { y: 1.6, xs: [-1.2, -0.4, 0.4, 1.2] },
  { y: 2.25, xs: [-0.8, 0, 0.8, 1.6] },
];
const OVERFLOW = { y: 2.9, step: 0.75, per: 5, from: -1.5 };
/** The body and both rows of hand-over spots in front of it, which nothing else may stand on. */
const MARKET_RESERVE = { x0: -1.9, y0: -1.3, x1: 1.9, y1: 2.6 };

/** Inside the band's inner edge, so the ring of sites beyond the last band keeps its room. */
const MARKET_IN = 4;
const MARKET_SPAN = 4;
const MARKET_THROWS = 800;
/** The avenue's stroke plus its lantern posts and a step. */
const MARKET_AVENUE = 2.4;
/** Keeps off a plot's building and its door; the yard's props make way for the Market. */
const MARKET_YARD = { x0: -3.9, y0: -3.5, x1: 3.9, y1: 4 };
const MARKET_GROVE = 2.4;
const MARKET_APART = 6;
const SQUARE_CLEAR = 4.5;

export const marketBox = (m: Market, pad = 0): Box => ({
  x0: m.at.x + MARKET_RESERVE.x0 - pad,
  y0: m.at.y + MARKET_RESERVE.y0 - pad,
  x1: m.at.x + MARKET_RESERVE.x1 + pad,
  y1: m.at.y + MARKET_RESERVE.y1 + pad,
});

export const marketBody = (m: Market): Box => ({
  x0: m.at.x - MARKET_BODY.w / 2,
  y0: m.at.y - MARKET_BODY.d / 2,
  x1: m.at.x + MARKET_BODY.w / 2,
  y1: m.at.y + MARKET_BODY.d / 2,
});

const overlaps = (a: Box, b: Box, pad = 0) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad;
const gapTo = (b: Box, p: Plot) => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1));

function marketBlocked(box: Box, band: number, before: readonly Market[]): boolean {
  const corners = [[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]] as const;
  const across = corners.map(([x, y]) => (x - y) / Math.SQRT2);
  if (corners.some(([x]) => x > 0) && Math.min(...across) < MARKET_AVENUE && Math.max(...across) > -MARKET_AVENUE) return true;
  if (overlaps(box, FORGE_BOX, FORGE_MARGIN)) return true;
  if (overlaps(box, { x0: -SQUARE_CLEAR, y0: -SQUARE_CLEAR, x1: SQUARE_CLEAR, y1: SQUARE_CLEAR })) return true;
  const plots = [band - 2, band - 1, band, band + 1].flatMap((b) => (b < 0 ? [] : scatterPlots(b)));
  if (plots.some((p) => overlaps(box, { x0: p.x + MARKET_YARD.x0, y0: p.y + MARKET_YARD.y0, x1: p.x + MARKET_YARD.x1, y1: p.y + MARKET_YARD.y1 }))) return true;
  const groves = [...FORGE_GROVES, ...Array.from({ length: band + 1 }, (_, i) => groveOf(i + 1)).filter((g): g is Pocket => g !== undefined)];
  if (groves.some((g) => gapTo(box, g.at) < MARKET_GROVE)) return true;
  return before.some((m) => overlaps(box, marketBox(m), MARKET_APART));
}

const marketCache = new Map<number, Market | null>();

/** Depends on the band alone, so a Market never moves as projects arrive. */
export function marketOf(band: number): Market | undefined {
  const cached = marketCache.get(band);
  if (cached !== undefined) return cached ?? undefined;
  const rnd = seeded(band * 6007 + 29);
  const before = Array.from({ length: band - 1 }, (_, i) => marketOf(i + 1)).filter((m): m is Market => m !== undefined);
  for (let t = 0; t < MARKET_THROWS; t++) {
    const at = polar(bandRadius(band) - MARKET_IN + rnd() * MARKET_SPAN, rnd() * 2 * Math.PI);
    const market: Market = { id: `market.${band}`, at };
    if (marketBlocked(marketBox(market), band, before)) continue;
    marketCache.set(band, market);
    return market;
  }
  marketCache.set(band, null);
  return undefined;
}

export function marketsFor(world: number): Market[] {
  return Array.from({ length: world }, (_, i) => marketOf(i + 1)).filter((m): m is Market => m !== undefined);
}

export function marketById(id: string): Market | undefined {
  const band = Number(/^market\.(\d+)$/.exec(id)?.[1]);
  return Number.isInteger(band) ? marketOf(band) : undefined;
}

export function marketSpot(market: Market, n: number): Plot {
  if (n < MARKET_SPOTS) {
    const row = SPOT_ROWS[Math.floor(n / 4)]!;
    return { x: market.at.x + row.xs[n % 4]!, y: market.at.y + row.y };
  }
  const k = n - MARKET_SPOTS;
  return { x: market.at.x + OVERFLOW.from + (k % OVERFLOW.per) * OVERFLOW.step, y: market.at.y + OVERFLOW.y + Math.floor(k / OVERFLOW.per) * 0.6 };
}

function ringOfSites(radius: number, arc: number, phase: number, world: number, keepOff: readonly Pocket[], kindOf: (k: number) => Resource): Pocket[] {
  const out: Pocket[] = [];
  const count = Math.floor((2 * Math.PI * radius) / arc);
  for (let i = 0; i < count; i++) {
    const at = polar(radius, (i / count) * 2 * Math.PI + phase);
    if (siteBlocked(at, world) || keepOff.some((p) => Math.hypot(p.at.x - at.x, p.at.y - at.y) < SITE_GAP)) continue;
    const kind = kindOf(out.length);
    out.push({ id: `${kind}.${out.filter((p) => p.kind === kind).length}`, kind, at, spots: SPOTS[kind] });
  }
  return out;
}

const cache = new Map<number, Pocket[]>();

/** A pure function of the world's size, so a new project never moves a site unless it widens the world. */
export function pocketsFor(world: number): Pocket[] {
  const cached = cache.get(world);
  if (cached) return cached;
  const outer = bandRadius(world);
  const water = ringOfSites(outer + SITE_BEYOND, SITE_ARC, 0.2, world, [], (k) => (k % 2 === 0 ? "quarry" : "lake"));
  const forest = ringOfSites(outer + FOREST_BEYOND, FOREST_ARC, 0, world, water, () => "forest");
  // Between the forests, in the gaps the water leaves, so a mine's trail runs in clear.
  const halfStep = Math.PI / Math.floor((2 * Math.PI * (outer + FOREST_BEYOND)) / FOREST_ARC);
  const gold = ringOfSites(outer + FOREST_BEYOND, FOREST_ARC, halfStep, world, [...water, ...forest], () => "gold");
  // Three quarters of a step round: the one phase that leaves room for a ground at every world size.
  const hunting = ringOfSites(outer + FOREST_BEYOND, FOREST_ARC, 1.5 * halfStep, world, [...water, ...forest, ...gold], () => "hunting");
  const pockets = [...FORGE_GROVES, ...groves(world), ...water, ...forest, ...gold, ...hunting];
  cache.set(world, pockets);
  return pockets;
}

/** Opened once every site of its kind is full; a golden-angle spiral keeps the extras off each other. */
export function extraSite(kind: ExtraKind, k: number, world: number): Pocket {
  // Gold and hunting take half-slots between the others, so adding them moves no other extra.
  const j = k * EXTRA_KINDS.length + (kind === "gold" ? EXTRA_KINDS.length - 0.5 : kind === "hunting" ? 1.5 : EXTRA_KINDS.indexOf(kind));
  const radius = bandRadius(world) + EXTRA_BEYOND + Math.floor(j / 9) * EXTRA_LAYER;
  let angle = 0.6 + j * GOLDEN;
  while (siteBlocked(polar(radius, angle), world)) angle += 0.35;
  return { id: `extra.${kind}.${k}`, kind, at: polar(radius, angle), spots: SPOTS[kind] };
}

export function pocketById(id: string, world: number): Pocket | undefined {
  const extra = id.match(/^extra\.(forest|quarry|lake|gold|hunting)\.(\d+)$/);
  if (extra) return extraSite(extra[1] as ExtraKind, Number(extra[2]), world);
  return pocketsFor(world).find((p) => p.id === id);
}

export function sitesInUse(world: number, worked: Iterable<string>): Pocket[] {
  const extras = new Map<string, Pocket>();
  for (const id of worked) {
    if (!id.startsWith("extra.") || extras.has(id)) continue;
    const site = pocketById(id, world);
    if (site) extras.set(id, site);
  }
  return [...pocketsFor(world), ...[...extras.values()].sort((a, b) => (a.id < b.id ? -1 : 1))];
}

/** The kinds of site a trade works, nearest first; read takes a grove among the houses as readily as the forest. */
export const SITES_OF: Partial<Record<Activity, readonly Resource[]>> = { read: ["grove", "forest"], run: ["quarry"], web: ["lake"], git: ["gold"], hunt: ["hunting"] };
export const EXTRA_OF: Partial<Record<Activity, ExtraKind>> = { read: "forest", run: "quarry", web: "lake", git: "gold", hunt: "hunting" };

const FOREST_FRONT = 1.9;
const FOREST_SPREAD = [0.25, -0.25, 0.75, -0.75];

/** A forest is worked from the side facing the village, so the trees stand behind whoever fells them. */
export function spotOf(site: Pocket, n: number): Plot {
  if (site.kind === "grove") return groveSpot(site, n);
  if (site.kind !== "forest") return spotAround(site.at, n);
  const facing = Math.atan2(-site.at.y, -site.at.x) + FOREST_SPREAD[n % FOREST_SPREAD.length]!;
  const radius = FOREST_FRONT + Math.floor(n / FOREST_SPREAD.length) * 0.8;
  return { x: site.at.x + Math.cos(facing) * radius, y: site.at.y + Math.sin(facing) * radius };
}

const GROVE_STAND = 1.1;
/** A building's half-footprint plus a step, which a grove's spot keeps off. */
const HOUSE_CLEAR = { x: 2.5, y: 2.2 };

function groveSpot(site: Pocket, n: number): Plot {
  const band = Number(site.id.split(".")[1]);
  const plots = platesAround(Number.isInteger(band) ? band : 1);
  const free = Array.from({ length: 16 }, (_, k) => {
    const angle = Math.atan2(site.at.y, site.at.x) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 8) + Math.PI / 2;
    return { x: site.at.x + Math.cos(angle) * GROVE_STAND, y: site.at.y + Math.sin(angle) * GROVE_STAND };
  }).filter((p) => !plots.some((q) => Math.abs(p.x - q.x) < HOUSE_CLEAR.x && Math.abs(p.y - q.y) < HOUSE_CLEAR.y));
  const apart: Plot[] = [];
  for (const p of free) if (apart.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 1)) apart.push(p);
  return apart[n] ?? spotAround(site.at, n);
}

export function spotAround(center: Plot, n: number): Plot {
  if (n === 0) return { x: center.x + 0.9, y: center.y + 0.5 };
  let ring = 1;
  let left = n - 1;
  while (left >= ring * 6) {
    left -= ring * 6;
    ring++;
  }
  const angle = (left / (ring * 6)) * 2 * Math.PI + ring;
  return { x: center.x + Math.cos(angle) * (0.9 + ring * 0.9), y: center.y + Math.sin(angle) * (0.9 + ring * 0.9) * 0.8 };
}
