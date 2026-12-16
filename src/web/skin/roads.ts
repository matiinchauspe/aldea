import { MARKET, pocketsFor, sitesInUse, type Pocket, type Resource } from "../../model/pockets";
import { bandRadius, FIRST_RING, FORGE_BOX, polar, RING_STEP, ringPlots } from "../../model/rings";
import type { Village } from "../../model/village";
import { noise } from "./colors";
import { entrance, footprintOf, FORGE_DOOR, FORGE_YARD, lanterns, rimPoint } from "./layout";

export interface Spot {
  x: number;
  y: number;
}

export interface Roads {
  avenue: Spot[];
  lanes: Spot[][];
  footpaths: [Spot, Spot][];
  trails: [Spot, Spot][];
  crossings: Spot[];
  route(from: Spot, to: Spot): Spot[];
}

const LANE_STEP = 2;
const SQUARE_NODE: Spot = { x: 0, y: 0 };

/** Wavelengths in tiles, so a small inner ring bends as gently as a wide outer one. */
const WANDER: readonly (readonly [amplitude: number, wavelength: number])[] = [
  [0.34, 22],
  [0.22, 13],
  [0.14, 7.5],
];
/** A lane swings away from each pocket beside it, which is most of what makes it wander. */
const SWERVE: Record<Resource, number> = { grove: 0.5, forest: 1, quarry: 1, lake: 1, gold: 1, hunting: 1 };
const SWERVE_REACH = 1.6;
/** A lake or a quarry needs room for its shore and its rock, where a grove only needs its trees. */
const POCKET_GAP: Record<Resource, number> = { grove: 1.05, forest: 1.6, quarry: 1.6, lake: 1.6, gold: 1.6, hunting: 1.6 };
/** The avenue meets every ring at its angle, so the rings hold still there. */
const AVENUE_ANGLE = Math.PI / 4;
const AVENUE_CALM = 3.5;
const CONNECTOR_BEND = 0.4;
const AVENUE_BEND = 0.25;
const SMOOTH = 3;
const ARC_MARGIN = 3.5;

/** The yard, not the reserved box, which would cut the inner lane's west half. */
const inForge = (p: Spot) => p.x > FORGE_YARD.x0 - 0.5 && p.x < FORGE_YARD.x1 + 0.5 && p.y > FORGE_YARD.y0 - 0.5 && p.y < FORGE_YARD.y1 + 0.5;
const FORGE_STEP: Spot = { x: FORGE_DOOR.x + 0.8, y: FORGE_DOOR.y };
const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

/** Inside the largest building's box plus a margin, around a plot any project could hold. */
const nearPlot = (p: Spot, rings: readonly number[]) => rings.some((ring) => ringPlots(ring).some((plot) => Math.abs(p.x - plot.x) <= 2.9 && Math.abs(p.y - plot.y) <= 2.5));

export function smooth(pts: readonly Spot[], closed: boolean, n = SMOOTH): Spot[] {
  if (pts.length < 3) return [...pts];
  const at = (i: number) => (closed ? pts[(i + pts.length) % pts.length]! : pts[Math.max(0, Math.min(pts.length - 1, i))]!);
  const out: Spot[] = [pts[0]!];
  const last = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < last; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) });
    }
  }
  return out;
}

function wander(band: number, angle: number, radius: number, pockets: readonly Pocket[]): number[] {
  const around = 2 * Math.PI * radius;
  let drift = 0;
  WANDER.forEach(([amplitude, wavelength], i) => {
    const cycles = Math.max(1, Math.round(around / wavelength));
    drift += amplitude * Math.sin(cycles * angle + band * (1.7 - i * 0.4) + i);
  });
  let swerve = 0;
  const here = polar(radius, angle);
  for (const pocket of pockets) {
    const reach = dist(pocket.at, here);
    if (reach > SWERVE_REACH * 2.5) continue;
    const side = Math.sign(Math.hypot(pocket.at.x, pocket.at.y) - radius);
    swerve -= side * SWERVE[pocket.kind] * Math.exp(-((reach / SWERVE_REACH) ** 2));
  }
  const fromAvenue = Math.abs(Math.atan2(Math.sin(angle - AVENUE_ANGLE), Math.cos(angle - AVENUE_ANGLE))) * radius;
  const calm = Math.min(1, fromAvenue / AVENUE_CALM);
  const ease = calm * calm * (3 - 2 * calm);
  return [(drift + swerve) * ease, (drift * 0.5 + swerve) * ease, swerve * ease, swerve * 0.5 * ease, 0];
}

const fromAvenue = (angle: number) => Math.atan2(Math.sin(angle - AVENUE_ANGLE), Math.cos(angle - AVENUE_ANGLE));

/** A lane runs out from the avenue only as far as the plots beside it, so an empty ring is not drawn as a road to nowhere. */
function arcOf(village: Village, band: number, radius: number, pockets: readonly Pocket[]): (angle: number) => boolean {
  const beside = village.workshops
    .filter((w) => !w.inForge && [band - 1, band].includes(Math.round((Math.hypot(w.plot.x, w.plot.y) - FIRST_RING) / RING_STEP)))
    .map((w) => w.plot);
  // The Forge stands between the first two bands, and its pockets' trails need a lane to reach.
  if (band <= 1 && village.workshops.some((w) => w.inForge)) beside.push(...pockets.filter((p) => p.id.startsWith("f.")).map((p) => p.at));
  const rel = beside.map((p) => fromAvenue(Math.atan2(p.y, p.x)));
  if (rel.length === 0) return (angle) => Math.abs(fromAvenue(angle)) < 1e-9;
  const margin = ARC_MARGIN / radius;
  const lo = Math.min(0, ...rel) - margin;
  const hi = Math.max(0, ...rel) + margin;
  if (hi - lo >= 2 * Math.PI - (2 * LANE_STEP) / radius) return () => true;
  return (angle) => fromAvenue(angle) >= lo && fromAvenue(angle) <= hi;
}

interface Graph {
  nodes: Spot[];
  edges: Map<number, Map<number, number>>;
}

function connect(graph: Graph, a: number, b: number) {
  if (a === b) return;
  const w = dist(graph.nodes[a]!, graph.nodes[b]!);
  for (const [from, to] of [[a, b], [b, a]] as const) {
    const out = graph.edges.get(from) ?? new Map<number, number>();
    out.set(to, w);
    graph.edges.set(from, out);
  }
}

function nearest(graph: Graph, p: Spot, among?: Iterable<number>): number {
  let best = 0;
  let bestD = Infinity;
  for (const i of among ?? graph.nodes.keys()) {
    const d = dist(graph.nodes[i]!, p);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

function shortest(graph: Graph, from: number, to: number): number[] {
  const best = new Map<number, number>([[from, 0]]);
  const via = new Map<number, number>();
  const open = new Set([from]);
  while (open.size > 0) {
    let at = -1;
    for (const i of open) if (at < 0 || best.get(i)! < best.get(at)!) at = i;
    open.delete(at);
    if (at === to) break;
    for (const [next, w] of graph.edges.get(at) ?? []) {
      const d = best.get(at)! + w;
      if (d < (best.get(next) ?? Infinity)) {
        best.set(next, d);
        via.set(next, at);
        open.add(next);
      }
    }
  }
  if (!best.has(to)) return [from, to];
  const path = [to];
  while (path[0] !== from) path.unshift(via.get(path[0]!)!);
  return path;
}

const cache = new WeakMap<Village, Roads>();

export function roadsOf(village: Village): Roads {
  const cached = cache.get(village);
  if (cached) return cached;
  const roads = build(village);
  cache.set(village, roads);
  return roads;
}

function build(village: Village): Roads {
  const graph: Graph = { nodes: [SQUARE_NODE], edges: new Map() };
  const add = (p: Spot) => graph.nodes.push(p) - 1;

  const lanes: Spot[][] = [];
  const bands: { ids: (number | undefined)[] }[] = [];
  const avenueIds: number[] = [0];
  const crossings: Spot[] = [];
  const pockets = pocketsFor(village.rings);
  for (let band = 0; band <= village.rings; band++) {
    const radius = bandRadius(band);
    const samples = Math.ceil((2 * Math.PI * radius) / LANE_STEP / 8) * 8;
    const beside = pockets.filter((p) => Math.abs(Math.hypot(p.at.x, p.at.y) - radius) < 2);
    const offPlots = (p: Spot) => !nearPlot(p, [band - 1, band]);
    const fits = (p: Spot) => offPlots(p) && beside.every((pocket) => dist(pocket.at, p) >= POCKET_GAP[pocket.kind]);
    const angles = Array.from({ length: samples }, (_, i) => (i / samples) * 2 * Math.PI);
    const choices = angles.map((angle) => wander(band, angle, radius, beside).map((o) => polar(radius + o, angle)));
    const pick = choices.map((options) => Math.max(0, options.findIndex(fits)));
    // The curve between two clear samples can still bow into a plot, so calm both ends until it does not.
    for (let pass = 0; pass < 6; pass++) {
      const ring = pick.map((k, i) => choices[i]![k]!);
      let calmed = false;
      for (let i = 0; i < samples; i++) {
        const span = smooth([-1, 0, 1, 2].map((d) => ring[(i + d + samples) % samples]!), false).slice(SMOOTH + 1, SMOOTH * 2);
        if (span.every(offPlots)) continue;
        for (const j of [i, (i + 1) % samples]) pick[j] = Math.min(choices[j]!.length - 1, pick[j]! + 1);
        calmed = true;
      }
      if (!calmed) break;
    }
    const drawn = arcOf(village, band, radius, pockets);
    const ids = pick.map((k, i) => {
      const p = choices[i]![k]!;
      return inForge(p) || !drawn(angles[i]!) ? undefined : add(p);
    });
    for (let i = 0; i < samples; i++) {
      const a = ids[i];
      const b = ids[(i + 1) % samples];
      if (a !== undefined && b !== undefined) connect(graph, a, b);
    }
    let start = ids.findIndex((id) => id === undefined);
    const loop = start < 0;
    if (loop) start = 0;
    if (loop) lanes.push(smooth(ids.map((id) => graph.nodes[id!]!), true));
    else {
      let run: Spot[] = [];
      for (let k = 0; k <= samples; k++) {
        const id = ids[(start + k) % samples];
        if (id === undefined) {
          if (run.length > 1) lanes.push(smooth(run, false));
          run = [];
        } else if (k < samples) run.push(graph.nodes[id]!);
      }
      if (run.length > 1) lanes.push(smooth(run, false));
    }
    bands.push({ ids });
    const onAvenue = ids[samples / 8];
    if (onAvenue !== undefined) avenueIds.push(onAvenue);
    if (onAvenue !== undefined && (ids[samples / 8 - 1] !== undefined || ids[samples / 8 + 1] !== undefined)) crossings.push(graph.nodes[onAvenue]!);
  }
  // 2.9 x 2.5 is the largest building plus a margin, tested at every sample rather than the midpoint,
  // so a long connector cannot clip a corner.
  const clearOfPlots = (a: Spot, b: Spot, ring: number) => {
    const steps = Math.ceil(dist(a, b) / 0.25);
    return ringPlots(ring).every((plot) => {
      for (let i = 0; i <= steps; i++) {
        const x = a.x + ((b.x - a.x) * i) / steps;
        const y = a.y + ((b.y - a.y) * i) / steps;
        if (Math.abs(x - plot.x) <= 2.9 && Math.abs(y - plot.y) <= 2.5) return false;
      }
      return true;
    });
  };
  const link = (from: number, to: number, ring: number) => {
    const [a, b] = [graph.nodes[from]!, graph.nodes[to]!];
    const len = dist(a, b);
    const n = Math.floor(len / 3.2);
    const bent: Spot[] = [a];
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1);
      const o = (noise(a.x * 3.1 + a.y * 1.7 + k * 5.3) - 0.5) * 2 * CONNECTOR_BEND;
      bent.push({ x: a.x + (b.x - a.x) * t - ((b.y - a.y) / len) * o, y: a.y + (b.y - a.y) * t + ((b.x - a.x) / len) * o });
    }
    bent.push(b);
    const line = smooth(bent, false);
    const clear = line.every((p, i) => i === 0 || clearOfPlots(line[i - 1]!, p, ring));
    const path = clear ? bent : [a, b];
    let prev = from;
    for (const p of path.slice(1, -1)) {
      const id = add(p);
      connect(graph, prev, id);
      prev = id;
    }
    connect(graph, prev, to);
    lanes.push(clear ? line : [a, b]);
  };
  const sampleAt = (band: number, angle: number, offset: number): number | undefined => {
    const ids = bands[band]!.ids;
    return ids[(((Math.round((angle / (2 * Math.PI)) * ids.length) + offset) % ids.length) + ids.length) % ids.length];
  };
  for (const angle of [0, Math.PI / 2]) {
    const id = sampleAt(0, angle, 0);
    if (id !== undefined && clearOfPlots(SQUARE_NODE, graph.nodes[id]!, 0)) link(0, id, 0);
  }
  for (let band = 1; band < bands.length; band++) {
    for (let j = 0; j < 3; j++) {
      const angle = (j * 2 * Math.PI) / 3 + band * 0.9 + 0.4;
      for (const offset of [0, 1, -1, 2, -2, 3, -3, 4, -4]) {
        const inner = sampleAt(band - 1, angle, offset);
        const outer = sampleAt(band, angle, offset);
        if (inner === undefined || outer === undefined) continue;
        const [a, b] = [graph.nodes[inner]!, graph.nodes[outer]!];
        if (!clearOfPlots(a, b, band - 1)) continue;
        link(inner, outer, band - 1);
        break;
      }
    }
  }
  const gate = entrance(village);
  const rim = rimPoint(village);
  avenueIds.push(add(gate), add(rim));
  // Crossings stay on the diagonal, where the rings are calmed to meet it; only the stretches between them bend,
  // and never the last, so the road passes square through the gate.
  const bentIds: number[] = [avenueIds[0]!];
  for (let i = 1; i < avenueIds.length; i++) {
    if (i === avenueIds.length - 1) {
      bentIds.push(avenueIds[i]!);
      continue;
    }
    const [a, b] = [graph.nodes[avenueIds[i - 1]!]!, graph.nodes[avenueIds[i]!]!];
    const len = dist(a, b);
    const n = Math.floor(len / 3.2);
    for (let k = 1; k <= n; k++) {
      const t = k / (n + 1);
      const o = (noise(i * 7.1 + k * 3.3 + 5) - 0.5) * 2 * AVENUE_BEND;
      bentIds.push(add({ x: a.x + (b.x - a.x) * t - ((b.y - a.y) / len) * o, y: a.y + (b.y - a.y) * t + ((b.x - a.x) / len) * o }));
    }
    bentIds.push(avenueIds[i]!);
  }
  for (let i = 1; i < bentIds.length; i++) connect(graph, bentIds[i - 1]!, bentIds[i]!);
  const avenue = smooth(bentIds.map((id) => graph.nodes[id]!), false);
  avenue[avenue.length - 1] = rim;

  const footpaths: [Spot, Spot][] = [];
  const trails: [Spot, Spot][] = [];
  const laneNodes = bands.flatMap((b) => b.ids.filter((id): id is number => id !== undefined));
  if (village.workshops.some((w) => w.inForge)) {
    connect(graph, add(FORGE_STEP), 0);
    footpaths.push([FORGE_STEP, SQUARE_NODE]);
  }
  for (const workshop of village.workshops) {
    if (workshop.inForge) continue;
    const door = { x: workshop.plot.x, y: workshop.plot.y + footprintOf(workshop).d / 2 + 0.4 };
    const doorId = add(door);
    // Doors face the camera, hence lanes in front first.
    const ring = Math.round((Math.hypot(workshop.plot.x, workshop.plot.y) - bandRadius(0) - 3.5) / 7);
    const near = [ring, ring + 1].flatMap((band) => (bands[band]?.ids ?? []).filter((id): id is number => id !== undefined));
    const ahead = near.filter((id) => graph.nodes[id]!.y >= door.y - 0.3);
    const target = nearest(graph, door, ahead.length > 0 ? ahead : near.length > 0 ? near : laneNodes);
    connect(graph, doorId, target);
    footpaths.push([door, graph.nodes[target]!]);
  }

  const sites = sitesOf(village);
  const blocked = trailBlocks(village, sites);
  for (const site of sites) {
    const from = trailEnd(site);
    const id = add(from);
    const byDistance = [...laneNodes].sort((a, b) => dist(graph.nodes[a]!, from) - dist(graph.nodes[b]!, from));
    const straight = byDistance.find((n) => !blocked(from, graph.nodes[n]!, site));
    const bend = straight === undefined ? bendFor(from, site, laneNodes, graph, blocked) : undefined;
    if (bend) {
      const turn = add(bend.at);
      connect(graph, id, turn);
      connect(graph, turn, bend.target);
      trails.push([from, bend.at], [bend.at, graph.nodes[bend.target]!]);
      continue;
    }
    const target = straight ?? byDistance[0]!;
    connect(graph, id, target);
    trails.push([from, graph.nodes[target]!]);
  }
  const marketId = add(MARKET);
  connect(graph, marketId, 0);
  trails.push([MARKET, SQUARE_NODE]);

  return {
    avenue,
    lanes,
    footpaths,
    trails,
    crossings,
    route(from, to) {
      const a = nearest(graph, from);
      const b = nearest(graph, to);
      const mid = shortest(graph, a, b).map((id) => graph.nodes[id]!);
      return [from, ...mid, to];
    },
  };
}

const sitesOf = (village: Village) => sitesInUse(village.rings, village.apprentices.flatMap((a) => (a.work ? [a.work.site] : [])));

const FOREST_FRONT = 2.6;

/** A forest is entered from the side facing the village, so its trail stops at the treeline rather than running into it. */
export function trailEnd(site: Pocket): Spot {
  if (site.kind !== "forest") return site.at;
  const r = Math.hypot(site.at.x, site.at.y);
  return { x: site.at.x * (1 - FOREST_FRONT / r), y: site.at.y * (1 - FOREST_FRONT / r) };
}

const BEND_REACH = [5, 8, 11, 14];
const BEND_TURN = [0.5, -0.5, 1, -1, 1.5, -1.5];

/** A site far out can have another standing in every straight way in, so its trail turns once to get round it. */
function bendFor(from: Spot, self: Pocket, laneNodes: readonly number[], graph: Graph, blocked: ReturnType<typeof trailBlocks>): { at: Spot; target: number } | undefined {
  const inward = Math.atan2(-from.y, -from.x);
  let best: { at: Spot; target: number; length: number } | undefined;
  for (const reach of BEND_REACH) {
    for (const turn of BEND_TURN) {
      const at = { x: from.x + Math.cos(inward + turn) * reach, y: from.y + Math.sin(inward + turn) * reach };
      if (blocked(from, at, self)) continue;
      const target = [...laneNodes].sort((a, b) => dist(graph.nodes[a]!, at) - dist(graph.nodes[b]!, at)).find((n) => !blocked(at, graph.nodes[n]!, self));
      if (target === undefined) continue;
      const length = reach + dist(at, graph.nodes[target]!);
      if (!best || length < best.length) best = { at, target, length };
    }
  }
  return best && { at: best.at, target: best.target };
}

const SITE_KEEP_OFF = 3.4;
const CAMP_KEEP_OFF = 4;

function trailBlocks(village: Village, sites: readonly Pocket[]): (a: Spot, b: Spot, self: Pocket) => boolean {
  const feet = village.workshops.filter((w) => !w.inForge).map((w) => footprintOf(w));
  const water = sites.filter((s) => s.kind === "quarry" || s.kind === "lake" || s.kind === "gold" || s.kind === "hunting");
  return (a, b, self) => {
    const steps = Math.ceil(dist(a, b) / 0.5);
    for (let k = 1; k < steps; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps };
      if (feet.some((f) => p.x > f.x - 0.3 && p.x < f.x + f.w + 0.3 && p.y > f.y - 0.3 && p.y < f.y + f.d + 0.3)) return true;
      if (p.x > FORGE_BOX.x0 && p.x < FORGE_BOX.x1 && p.y > FORGE_BOX.y0 && p.y < FORGE_BOX.y1 && !self.id.startsWith("f.")) return true;
      if (dist(p, village.outskirts) < CAMP_KEEP_OFF) return true;
      if (water.some((s) => s !== self && dist(p, s.at) < SITE_KEEP_OFF)) return true;
    }
    return false;
  };
}

type Pair = [number, number];

interface Features {
  roads: [Pair, Pair][];
  sites: Pair[];
  /** The forest sites and their trails: the woods grow round them, so they clear no meadow. */
  woods: { trails: [Pair, Pair][]; sites: Pair[] };
}

const featureCache = new WeakMap<Village, Features>();

export function groundFeatures(village: Village): Features {
  const cached = featureCache.get(village);
  if (cached) return cached;
  const net = roadsOf(village);
  const all = sitesOf(village);
  const fronts = all.filter((p) => p.kind === "forest").map(trailEnd);
  const inWoods = ([a]: [Spot, Spot]) => fronts.some((f) => f.x === a.x && f.y === a.y);
  const pair = ([a, b]: [Spot, Spot]): [Pair, Pair] => [[a.x, a.y], [b.x, b.y]];
  const roads: [Pair, Pair][] = [...net.footpaths, ...net.trails.filter((t) => !inWoods(t))].map(pair);
  for (const line of [net.avenue, ...net.lanes]) for (let i = 1; i < line.length; i++) roads.push([[line[i - 1]!.x, line[i - 1]!.y], [line[i]!.x, line[i]!.y]]);
  const sites: Pair[] = all.filter((p) => p.kind !== "forest").map((p) => [p.at.x, p.at.y]);
  sites.push([MARKET.x, MARKET.y]);
  const woods = { trails: net.trails.filter(inWoods).map(pair), sites: all.filter((p) => p.kind === "forest").map((p): Pair => [p.at.x, p.at.y]) };
  const features = { roads, sites, woods };
  featureCache.set(village, features);
  return features;
}

const AVENUE_POST_STEP = 7;
const AVENUE_POST_OFFSET = 1.7;

const postCache = new WeakMap<Village, Spot[]>();

export function postsOf(village: Village): Spot[] {
  let posts = postCache.get(village);
  if (!posts) {
    const strokes = strokesOf(village);
    posts = rawPosts(village).filter((p) => strokes.every(([a, b, pad]) => pointGap(p, a, b) >= pad - 0.15));
    postCache.set(village, posts);
  }
  return posts;
}

/** The prototype's (1.25, 0.2) sits on our wider avenue, so the corners between the roads are tried a little further out. */
const SIGN_SPOTS: readonly Pair[] = [1.5, 1.75, 2].flatMap((s) => ([[1, 0.16], [0.16, 1], [-1, -0.16], [-0.16, -1]] as const).map(([x, y]): Pair => [x * s, y * s]));

const signCache = new WeakMap<Village, Spot[]>();

export function signpostsOf(village: Village): Spot[] {
  let signs = signCache.get(village);
  if (!signs) {
    const strokes = strokesOf(village);
    const posts = postsOf(village);
    signs = roadsOf(village).crossings.flatMap((at) => {
      const spot = SIGN_SPOTS.map(([dx, dy]) => ({ x: at.x + dx, y: at.y + dy })).find(
        (p) => strokes.every(([a, b, pad]) => pointGap(p, a, b) >= pad + 0.2) && posts.every((q) => dist(p, q) >= 0.8),
      );
      return spot ? [spot] : [];
    });
    signCache.set(village, signs);
  }
  return signs;
}

function pointGap(p: Spot, a: readonly [number, number], b: readonly [number, number]): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a[0]) * dx + (p.y - a[1]) * dy) / len));
  return Math.hypot(p.x - a[0] - t * dx, p.y - a[1] - t * dy);
}

function rawPosts(village: Village): Spot[] {
  const posts = lanterns(village);
  const gate = entrance(village);
  const line = roadsOf(village).avenue;
  const total = line.slice(1).reduce((sum, p, i) => sum + dist(line[i]!, p), 0);
  for (let at = AVENUE_POST_STEP + 2; at < total - AVENUE_POST_STEP; at += AVENUE_POST_STEP) {
    let walked = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1]!;
      const b = line[i]!;
      const len = dist(a, b);
      if (walked + len < at) {
        walked += len;
        continue;
      }
      const t = (at - walked) / len;
      const nx = -(b.y - a.y) / len;
      const ny = (b.x - a.x) / len;
      const x = a.x + (b.x - a.x) * t;
      const y = a.y + (b.y - a.y) * t;
      // The gate brings its own lamps.
      if (dist({ x, y }, gate) >= 5) for (const side of [-1, 1]) posts.push({ x: x + nx * side * AVENUE_POST_OFFSET, y: y + ny * side * AVENUE_POST_OFFSET });
      break;
    }
  }
  return posts;
}

const STROKE_REACH = { avenue: 0.7, lane: 0.38, footpath: 0.3, trail: 0.3 };

/** The Square's plaza is paved over these, so props there are exempt. */
export function strokesOf(village: Village): [[number, number], [number, number], number][] {
  const net = roadsOf(village);
  const out: [[number, number], [number, number], number][] = [];
  const line = (l: readonly Spot[], pad: number) => {
    for (let i = 1; i < l.length; i++) out.push([[l[i - 1]!.x, l[i - 1]!.y], [l[i]!.x, l[i]!.y], pad]);
  };
  line(net.avenue, STROKE_REACH.avenue);
  for (const l of net.lanes) line(l, STROKE_REACH.lane);
  for (const [a, b] of net.footpaths) line([a, b], STROKE_REACH.footpath);
  for (const [a, b] of net.trails) line([a, b], STROKE_REACH.trail);
  return out;
}

