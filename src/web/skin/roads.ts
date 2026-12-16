import { marketBody, marketsFor, sitesInUse, type Pocket } from "../../model/pockets";
import { FORGE_BOX, scatterIndexOf, seedOf, seeded } from "../../model/scatter";
import type { Village } from "../../model/village";
import { entrance, footprintOf, FORGE_DOOR, lanterns, rimPoint } from "./layout";
import { avenueControls, nearestOn, needed, pathOf, positionOn, smooth, startingAt, type Spot } from "./paths";

export type { Spot };

export interface Roads {
  avenue: Spot[];
  lanes: Spot[][];
  footpaths: [Spot, Spot][];
  trails: [Spot, Spot][];
  /** Where villagers cross open grass to reach a path: walked, never drawn. */
  grass: [Spot, Spot][];
  crossings: Spot[];
  route(from: Spot, to: Spot): Spot[];
}

const SQUARE_NODE: Spot = { x: 0, y: 0 };

const FORGE_STEP: Spot = { x: FORGE_DOOR.x + 0.8, y: FORGE_DOOR.y };
const dist = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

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

const CROSSING_APART = 6;
const AVENUE_SNAP = 1.4;

function build(village: Village): Roads {
  const graph: Graph = { nodes: [SQUARE_NODE], edges: new Map() };
  const add = (p: Spot) => graph.nodes.push(p) - 1;

  const gate = entrance(village);
  const rim = rimPoint(village);
  const gateReach = (gate.x + gate.y) * Math.SQRT1_2;
  const avenue = smooth([...avenueControls(gateReach - 3.5), gate, rim], false);
  avenue[avenue.length - 1] = rim;
  const avenueIds = avenue.map((p, i) => (i === 0 ? 0 : add(p)));
  for (let i = 1; i < avenueIds.length; i++) connect(graph, avenueIds[i - 1]!, avenueIds[i]!);

  const lanes: Spot[][] = [];
  const crossings: Spot[] = [];
  const laneIds = new Map<number, number[]>();
  const own = village.workshops.filter((w) => !w.inForge).map((w) => ({ w, slot: scatterIndexOf(w.plot) }));
  const occupied = new Set(own.map((o) => o.slot));
  const bare = (slot: number) => slot < 0 || pathOf(slot).join === "none";
  const slots = needed([...occupied].filter((i) => !bare(i)));
  // A path nobody lives on is drawn only from where the first path meets it, so none starts in the grass.
  const entry = new Map<number, { at: number; point: Spot }>();
  for (const slot of slots) {
    const { join, points } = pathOf(slot);
    if (typeof join !== "number") continue;
    const point = points.at(-1)!;
    const at = positionOn(pathOf(join).points, point);
    if (at < (entry.get(join)?.at ?? Infinity)) entry.set(join, { at, point });
  }
  for (const slot of slots) {
    const { points, join } = pathOf(slot);
    const line = occupied.has(slot) ? [...points] : startingAt(points, entry.get(slot)!.point);
    if (join === "avenue") {
      const snap = nearestOn(avenue, line.at(-1)!);
      if (dist(snap, line.at(-1)!) < AVENUE_SNAP) line[line.length - 1] = snap;
      if (crossings.every((c) => dist(c, line.at(-1)!) >= CROSSING_APART) && dist(line.at(-1)!, gate) >= CROSSING_APART) crossings.push(line.at(-1)!);
    }
    const ids = line.map(add);
    for (let i = 1; i < ids.length; i++) connect(graph, ids[i - 1]!, ids[i]!);
    const end = ids.at(-1)!;
    const among = join === "avenue" ? avenueIds : typeof join === "number" ? laneIds.get(join) ?? [0] : [0];
    connect(graph, end, nearest(graph, graph.nodes[end]!, among));
    laneIds.set(slot, ids);
    lanes.push(line);
  }

  const footpaths: [Spot, Spot][] = [];
  const trails: [Spot, Spot][] = [];
  const grass: [Spot, Spot][] = [];
  const crossing = new Map<string, Pocket | undefined>();
  const key = (a: number, b: number) => `${Math.min(a, b)}:${Math.max(a, b)}`;
  const cross = (a: number, b: number, self?: Pocket) => {
    connect(graph, a, b);
    crossing.set(key(a, b), self);
    grass.push([graph.nodes[a]!, graph.nodes[b]!]);
  };
  // Not a door node: a walker meeting a path at the door would run across the front of the building.
  const laneNodes = [0, ...avenueIds.slice(1), ...[...laneIds.values()].flatMap((ids) => ids.slice(1))];
  if (village.workshops.some((w) => w.inForge)) {
    connect(graph, add(FORGE_STEP), 0);
    footpaths.push([FORGE_STEP, SQUARE_NODE]);
  }
  for (const { w, slot } of own) {
    if (!bare(slot)) continue;
    const door = { x: w.plot.x, y: w.plot.y + footprintOf(w).d / 2 + 0.4 };
    cross(add(door), nearest(graph, door, laneNodes));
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
      cross(id, turn, site);
      cross(turn, bend.target, site);
      continue;
    }
    const target = straight ?? byDistance[0]!;
    cross(id, target, site);
  }
  for (const market of marketsFor(village.world)) {
    const front = { x: market.at.x, y: market.at.y + MARKET_FRONT };
    const id = add(front);
    const byDistance = [...laneNodes].sort((a, b) => dist(graph.nodes[a]!, front) - dist(graph.nodes[b]!, front));
    const straight = byDistance.find((n) => !blocked(front, graph.nodes[n]!));
    const bend = straight === undefined ? bendFor(front, undefined, laneNodes, graph, blocked) : undefined;
    if (bend) {
      const turn = add(bend.at);
      cross(id, turn);
      cross(turn, bend.target);
    } else cross(id, straight ?? byDistance[0]!);
  }

  return {
    avenue,
    lanes,
    footpaths,
    trails,
    grass,
    crossings,
    route(from, to) {
      const ids = shortest(graph, nearest(graph, from), nearest(graph, to));
      const out = [from];
      ids.forEach((id, k) => {
        if (k > 0 && crossing.has(key(ids[k - 1]!, id))) out.push(...wander(graph.nodes[ids[k - 1]!]!, graph.nodes[id]!, crossing.get(key(ids[k - 1]!, id)), blocked));
        out.push(graph.nodes[id]!);
      });
      out.push(to);
      return out;
    },
  };
}

const sitesOf = (village: Village) => sitesInUse(village.world, village.apprentices.flatMap((a) => (a.work ? [a.work.site] : [])));

const FOREST_FRONT = 2.6;
/** Past the overflow row, so the way in does not run through the carriers waiting there. */
const MARKET_FRONT = 3.1;

/** A forest is entered from the side facing the village, so its trail stops at the treeline rather than running into it. */
export function trailEnd(site: Pocket): Spot {
  if (site.kind !== "forest") return site.at;
  const r = Math.hypot(site.at.x, site.at.y);
  return { x: site.at.x * (1 - FOREST_FRONT / r), y: site.at.y * (1 - FOREST_FRONT / r) };
}

const BEND_REACH = [5, 8, 11, 14, 18, 24];
const BEND_TURN = [0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5];

/** A site far out can have another standing in every straight way in, so its trail turns once to get round it. */
function bendFor(from: Spot, self: Pocket | undefined, laneNodes: readonly number[], graph: Graph, blocked: Blocked): { at: Spot; target: number } | undefined {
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

type Blocked = (a: Spot, b: Spot, self?: Pocket) => boolean;

const WANDER_MIN = 3;
const WANDER_MAX = 0.9;
/** A lake's or quarry's shore is not known here, so a drifted point keeps this far from its centre. */
const SITE_ROOM = 9;
const tripOf = seeded(seedOf("wander"));

function wander(a: Spot, b: Spot, self: Pocket | undefined, blocked: Blocked): Spot[] {
  const len = dist(a, b);
  if (len < WANDER_MIN) return [];
  const [nx, ny] = [-(b.y - a.y) / len, (b.x - a.x) / len];
  const turns = len > 10 ? 2 : 1;
  const out: Spot[] = [];
  let prev = a;
  for (let k = 1; k <= turns; k++) {
    const t = k / (turns + 1);
    const off = (tripOf() * 2 - 1) * Math.min(WANDER_MAX, len * 0.1);
    const p = { x: a.x + (b.x - a.x) * t + nx * off, y: a.y + (b.y - a.y) * t + ny * off };
    if ((self && dist(p, self.at) < SITE_ROOM) || blocked(prev, p, self)) continue;
    out.push(p);
    prev = p;
  }
  return out.length > 0 && blocked(prev, b, self) ? [] : out;
}

function trailBlocks(village: Village, sites: readonly Pocket[]): Blocked {
  const feet = village.workshops.filter((w) => !w.inForge).map((w) => footprintOf(w));
  const water = sites.filter((s) => s.kind === "quarry" || s.kind === "lake" || s.kind === "gold" || s.kind === "hunting");
  const markets = marketsFor(village.world).map(marketBody);
  return (a, b, self) => {
    const steps = Math.ceil(dist(a, b) / 0.25);
    for (let k = 1; k < steps; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps };
      if (feet.some((f) => p.x > f.x - 0.5 && p.x < f.x + f.w + 0.5 && p.y > f.y - 0.5 && p.y < f.y + f.d + 0.5)) return true;
      if (p.x > FORGE_BOX.x0 && p.x < FORGE_BOX.x1 && p.y > FORGE_BOX.y0 && p.y < FORGE_BOX.y1 && !self?.id.startsWith("f.")) return true;
      if (dist(p, village.outskirts) < CAMP_KEEP_OFF) return true;
      if (markets.some((m) => p.x > m.x0 - 0.5 && p.x < m.x1 + 0.5 && p.y > m.y0 - 0.5 && p.y < m.y1 + 0.5)) return true;
      if (water.some((s) => s !== self && dist(p, s.at) < SITE_KEEP_OFF)) return true;
    }
    return false;
  };
}

type Pair = [number, number];

interface Features {
  roads: [Pair, Pair][];
  sites: Pair[];
  /** The forest sites and the grass crossings to them: the woods grow round them, so they clear no meadow. */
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
  const roads: [Pair, Pair][] = [...net.footpaths, ...net.trails].map(pair);
  for (const line of [net.avenue, ...net.lanes]) for (let i = 1; i < line.length; i++) roads.push([[line[i - 1]!.x, line[i - 1]!.y], [line[i]!.x, line[i]!.y]]);
  const sites: Pair[] = all.filter((p) => p.kind !== "forest").map((p) => [p.at.x, p.at.y]);
  for (const m of marketsFor(village.world)) sites.push([m.at.x, m.at.y]);
  const woods = { trails: net.grass.filter(inWoods).map(pair), sites: all.filter((p) => p.kind === "forest").map((p): Pair => [p.at.x, p.at.y]) };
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

