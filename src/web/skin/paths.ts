import { groveOf, marketBox, marketOf } from "../../model/pockets";
import { OVEN, SELLER_AT, STALL, WELL_AT } from "./layout";
import { bandRadius, inForgeBox, PLOT_BOX, scatterPlots, scatterSlot } from "../../model/scatter";

export interface Spot {
  x: number;
  y: number;
}

/** A number is the slot of an earlier path this one meets. */
export type Join = "square" | "avenue" | number;

export interface Path {
  /** Empty when join is none. */
  points: Spot[];
  join: Join | "none";
}

const CELL = 0.5;
const HALF = 512;
const WIDTH = 1024;
/** A cell is blocked when its centre is this far inside a plot's box, so any point of a free cell is outside it. */
const INFLATE = CELL / 2;
const GROVE_BLOCK = 1.7;
const SQUARE_REACH = 2.8;
/** A door sits at plot.y + 2.4, and a Hall's wall ends about 1.9 below the plot's centre. */
const FRONT = 2.3;
const DOOR_OFFSET = 2.4;
const AVENUE_REACH = 0.5;
const AVENUE_STEP = 3;
const LOOKAHEAD = 14;
const SAMPLE = 0.25;
const NEAR_BLOCK = 1.7;
const WIND = 1.3;
const ROOM_BEYOND = 5;
const JOIN_SLACK = 0.6;

const PLAZA_ROOM = 0.8;
const PLAZA_PROPS = [
  { x0: STALL.x, y0: STALL.y, x1: STALL.x + STALL.w, y1: STALL.y + STALL.d },
  { x0: OVEN.x, y0: OVEN.y, x1: OVEN.x + OVEN.w, y1: OVEN.y + OVEN.d },
  { x0: WELL_AT.x - 0.6, y0: WELL_AT.y - 0.6, x1: WELL_AT.x + 0.6, y1: WELL_AT.y + 0.6 },
  { x0: SELLER_AT.x - 0.4, y0: SELLER_AT.y - 0.4, x1: SELLER_AT.x + 0.4, y1: SELLER_AT.y + 0.4 },
];
const onPlazaProp = (x: number, y: number) => PLAZA_PROPS.some((r) => x > r.x0 - PLAZA_ROOM && x < r.x1 + PLAZA_ROOM && y > r.y0 - PLAZA_ROOM && y < r.y1 + PLAZA_ROOM);

const cellOf = (v: number) => Math.round(v / CELL);
const keyOf = (ix: number, iy: number) => (ix + HALF) * WIDTH + (iy + HALF);

export function smooth(pts: readonly Spot[], closed: boolean, n = 3): Spot[] {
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

const avenueOffset = (s: number) => (0.2 * Math.sin(s * 0.31) + 0.08 * Math.sin(s * 0.83 + 1)) * Math.min(1, s / 6);

/** The same prefix whatever the island grows to. */
export function avenueControls(reach: number): Spot[] {
  const out: Spot[] = [];
  for (let s = 0; s <= reach; s += AVENUE_STEP) {
    const o = avenueOffset(s);
    out.push({ x: (s - o) * Math.SQRT1_2, y: (s + o) * Math.SQRT1_2 });
  }
  return out;
}

let avenueRef: Spot[] | undefined;
const avenueLine = () => (avenueRef ??= smooth(avenueControls(260), false));

const onAvenueCell = (x: number, y: number) => {
  const s = (x + y) * Math.SQRT1_2;
  return s > SQUARE_REACH && Math.abs((y - x) * Math.SQRT1_2 - avenueOffset(s)) < AVENUE_REACH;
};

/** Costlier ground in places is what makes a path bend instead of running straight. */
const terrain = (x: number, y: number) => 0.5 + 0.5 * Math.sin(x * 0.23 + 1.7 * Math.sin(y * 0.17)) * Math.cos(y * 0.21 + 1.3 * Math.sin(x * 0.13));

/** A lane is smoothed after routing, so a Market keeps it a stroke's width further off than a plot does. */
const LANE_REACH = 0.6;

/** Which band first needed a cell to stay clear, so a slot in band b only sees what bands up to b + 1 put there. */
const blocked = new Map<number, number>();
let marked = 0;

function mark(x: number, y: number, rx: number, ry: number, band: number) {
  for (let ix = cellOf(x - rx); ix <= cellOf(x + rx); ix++) {
    for (let iy = cellOf(y - ry); iy <= cellOf(y + ry); iy++) {
      if (Math.abs(ix * CELL - x) >= rx || Math.abs(iy * CELL - y) >= ry) continue;
      const k = keyOf(ix, iy);
      blocked.set(k, Math.min(blocked.get(k) ?? band, band));
    }
  }
}

function ensure(level: number) {
  for (; marked <= level; marked++) {
    for (const plot of scatterPlots(marked)) mark(plot.x, plot.y, PLOT_BOX.x + INFLATE, PLOT_BOX.y + INFLATE, marked);
    const grove = marked > 0 ? groveOf(marked) : undefined;
    if (grove) mark(grove.at.x, grove.at.y, GROVE_BLOCK, GROVE_BLOCK, marked);
    // A band's Market stands among the plots of the band inside it, so it blocks from that band on.
    const market = marketOf(marked + 1);
    if (market) {
      const box = marketBox(market, INFLATE + LANE_REACH);
      mark((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, (box.x1 - box.x0) / 2, (box.y1 - box.y0) / 2, marked);
    }
  }
}

const owners = new Map<number, number>();
const paths: Path[] = [];
let failures = 0;
export const pathFailures = () => failures;

export class Heap {
  private items: [number, number][] = [];
  get size() {
    return this.items.length;
  }
  push(cost: number, cell: number) {
    const a = this.items;
    a.push([cost, cell]);
    for (let i = a.length - 1; i > 0; ) {
      const p = (i - 1) >> 1;
      if (a[p]![0] <= a[i]![0]) break;
      [a[p], a[i]] = [a[i]!, a[p]!];
      i = p;
    }
  }
  pop(): [number, number] {
    const a = this.items;
    const top = a[0]!;
    const last = a.pop()!;
    if (a.length > 0) {
      a[0] = last;
      for (let i = 0; ; ) {
        const [l, r] = [2 * i + 1, 2 * i + 2];
        let m = i;
        if (l < a.length && a[l]![0] < a[m]![0]) m = l;
        if (r < a.length && a[r]![0] < a[m]![0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i]!, a[m]!];
        i = m;
      }
    }
    return top;
  }
}

const NEIGHBOURS: readonly [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

const alongside = (line: readonly Spot[], p: Spot) => {
  const q = nearestOn(line, p);
  return Math.hypot(p.x - q.x, p.y - q.y) <= JOIN_SLACK;
};

export function nearestOn(line: readonly Spot[], p: Spot): Spot {
  let best = line[0]!;
  let bestD = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
    const q = { x: a.x + t * dx, y: a.y + t * dy };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < bestD) {
      bestD = d;
      best = q;
    }
  }
  return best;
}

function project(line: readonly Spot[], p: Spot): { i: number; q: Spot; at: number } {
  let best = { i: 0, q: line[0]!, at: 0 };
  let bestD = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i]!, line[i + 1]!];
    const [dx, dy] = [b.x - a.x, b.y - a.y];
    const len = dx * dx + dy * dy;
    const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
    const q = { x: a.x + t * dx, y: a.y + t * dy };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < bestD) {
      bestD = d;
      best = { i, q, at: i + t };
    }
  }
  return best;
}

export const positionOn = (line: readonly Spot[], p: Spot): number => project(line, p).at;

export function startingAt(line: readonly Spot[], p: Spot): Spot[] {
  const { i, q } = project(line, p);
  return [q, ...line.slice(i + 1)];
}

function walk(line: readonly Spot[], from: { i: number; q: Spot }, by: number, forward: boolean): Spot {
  let p = from.q;
  let left = by;
  for (let i = forward ? from.i + 1 : from.i; i >= 0 && i < line.length; i += forward ? 1 : -1) {
    const v = line[i]!;
    const d = Math.hypot(v.x - p.x, v.y - p.y);
    if (d >= left) return d === 0 ? p : { x: p.x + ((v.x - p.x) * left) / d, y: p.y + ((v.y - p.y) * left) / d };
    left -= d;
    p = v;
  }
  return p;
}

const MERGE_RUNS = [3, 4.5, 6, 8, 11, 14];
const MERGE_BACKS = [3, 2, 4, 5, 1.5];
const MAX_MERGE = 50;
const MAX_MERGE_LOOSE = 75;
const MERGE_KINK = 0.6;
/** A workshop this close to a path or the avenue has no path of its own: its door is as good as a stub. */
const STUB = 4;

function cutBack(path: readonly Spot[], by: number): Spot[] {
  let left = by;
  for (let i = path.length - 1; i > 0; i--) {
    const [a, b] = [path[i - 1]!, path[i]!];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d > left) {
      const cut = { x: b.x + ((a.x - b.x) * left) / d, y: b.y + ((a.y - b.y) * left) / d };
      // A vertex hugging the cut would kink the curve through them.
      return [...path.slice(0, d - left < MERGE_KINK && i > 1 ? i - 1 : i), cut];
    }
    left -= d;
  }
  return [path[0]!];
}

/** Meets the target downstream of where the path reached it, so the two form a Y. */
function merge(pulled: readonly Spot[], target: readonly Spot[], awayFromSquare: boolean, sound: (line: readonly Spot[], joined?: readonly Spot[]) => boolean): Spot[] | undefined {
  const hit = project(target, pulled.at(-1)!);
  let loosest: { line: Spot[]; angle: number } | undefined;
  for (const run of MERGE_RUNS) {
    const m = walk(target, hit, run, !awayFromSquare);
    const onto = project(target, m);
    const [a, b] = [target[onto.i]!, target[onto.i + 1]!];
    const flow = awayFromSquare ? { x: a.x - b.x, y: a.y - b.y } : { x: b.x - a.x, y: b.y - a.y };
    for (const back of MERGE_BACKS) {
      const bent = [...cutBack(pulled, back), m];
      const smoothed = smooth(bent, false);
      const line = sound(smoothed, target) ? smoothed : sound(bent, target) ? bent : undefined;
      if (!line) continue;
      const last = [line.at(-1)!.x - line.at(-2)!.x, line.at(-1)!.y - line.at(-2)!.y];
      const cos = (last[0]! * flow.x + last[1]! * flow.y) / (Math.hypot(last[0]!, last[1]!) * Math.hypot(flow.x, flow.y) || 1);
      const angle = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI;
      if (angle <= MAX_MERGE) return line;
      if (angle <= MAX_MERGE_LOOSE && (!loosest || angle < loosest.angle)) loosest = { line, angle };
    }
  }
  return loosest?.line;
}

function routeOf(index: number): Path {
  const { plot, band } = scatterSlot(index);
  const level = band + 1;
  ensure(level);
  const limit = bandRadius(level) + ROOM_BEYOND;
  const door: Spot = { x: plot.x, y: plot.y + DOOR_OFFSET };

  /** Joins whose merge came out as a cut-off T: the search goes on without them. */
  const refused = new Set<Join>();
  const inOwnBox = (x: number, y: number) => Math.abs(x - plot.x) < PLOT_BOX.x + INFLATE && Math.abs(y - plot.y) < PLOT_BOX.y + INFLATE;
  const isBlocked = (ix: number, iy: number) => {
    const [x, y] = [ix * CELL, iy * CELL];
    if (Math.hypot(x, y) > limit || inForgeBox({ x, y }, INFLATE) || onPlazaProp(x, y)) return true;
    if (refused.size > 0 && ((refused.has("avenue") && onAvenueCell(x, y)) || refused.has(owners.get(keyOf(ix, iy))!))) return true;
    const b = blocked.get(keyOf(ix, iy));
    if (b === undefined || b > level) return false;
    return !(inOwnBox(x, y) && y >= plot.y + FRONT);
  };
  const free = (p: Spot) => !isBlocked(cellOf(p.x), cellOf(p.y));
  const clear = (a: Spot, b: Spot) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / SAMPLE));
    for (let i = 0; i <= steps; i++) if (!free({ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps })) return false;
    return true;
  };

  /** Margins kept round buildings would reject the door cell and the stretch beside the joined path. */
  const sound = (line: readonly Spot[], joined?: readonly Spot[]) =>
    line.every((p, i) => {
      if (i === 0) return true;
      const a = line[i - 1]!;
      const steps = Math.max(1, Math.ceil(Math.hypot(p.x - a.x, p.y - a.y) / SAMPLE));
      for (let k = 0; k <= steps; k++) {
        const q = { x: a.x + ((p.x - a.x) * k) / steps, y: a.y + ((p.y - a.y) * k) / steps };
        if (Math.hypot(q.x - door.x, q.y - door.y) > 1e-6 && !(joined && alongside(joined, q)) && !free(q)) return false;
      }
      return true;
    });

  let start: [number, number] | undefined;
  let nearest = Infinity;
  for (let dx = -3; dx <= 3; dx++) {
    for (let dy = -3; dy <= 3; dy++) {
      const [ix, iy] = [cellOf(door.x) + dx, cellOf(door.y) + dy];
      const d = Math.hypot(ix * CELL - door.x, iy * CELL - door.y);
      if (d < nearest && !isBlocked(ix, iy)) {
        nearest = d;
        start = [ix, iy];
      }
    }
  }
  if (!start) return fallback(door);

  for (;;) {
    const best = new Map<number, number>();
    const via = new Map<number, number>();
    const heap = new Heap();
    const startKey = keyOf(start[0], start[1]);
    best.set(startKey, 0);
    heap.push(0, startKey);
    let reached: { key: number; join: Join } | undefined;
    while (heap.size > 0) {
      const [cost, key] = heap.pop();
      if (cost > best.get(key)!) continue;
      const [ix, iy] = [Math.floor(key / WIDTH) - HALF, (key % WIDTH) - HALF];
      const [x, y] = [ix * CELL, iy * CELL];
      const owner = owners.get(key);
      const join: Join | undefined = Math.abs(x) < SQUARE_REACH && Math.abs(y) < SQUARE_REACH ? "square" : onAvenueCell(x, y) ? "avenue" : owner;
      if (join !== undefined) {
        reached = { key, join };
        break;
      }
      for (const [dx, dy] of NEIGHBOURS) {
        const [nx, ny] = [ix + dx, iy + dy];
        if (isBlocked(nx, ny) || (dx !== 0 && dy !== 0 && (isBlocked(ix + dx, iy) || isBlocked(ix, iy + dy)))) continue;
        const near = isBlocked(nx + 1, ny) || isBlocked(nx - 1, ny) || isBlocked(nx, ny + 1) || isBlocked(nx, ny - 1);
        const step = (dx !== 0 && dy !== 0 ? Math.SQRT2 : 1) * CELL * (1 + WIND * terrain(nx * CELL, ny * CELL)) * (near ? NEAR_BLOCK : 1);
        const nk = keyOf(nx, ny);
        const total = cost + step;
        if (total < (best.get(nk) ?? Infinity)) {
          best.set(nk, total);
          via.set(nk, key);
          heap.push(total, nk);
        }
      }
    }
    if (!reached) return refused.size > 0 ? { points: [], join: "none" } : fallback(door);

    const cells = [reached.key];
    while (cells[0] !== startKey) cells.unshift(via.get(cells[0]!)!);
    if (reached.join !== "square" && cells.length * CELL < STUB) return { points: [], join: "none" };
    const raw: Spot[] = [door, ...cells.map((k) => ({ x: (Math.floor(k / WIDTH) - HALF) * CELL, y: ((k % WIDTH) - HALF) * CELL }))];

    const pulled: Spot[] = [raw[0]!];
    for (let i = 0; i < raw.length - 1; ) {
      let j = Math.min(raw.length - 1, i + LOOKAHEAD);
      while (j > i + 1 && !clear(raw[i]!, raw[j]!)) j--;
      pulled.push(raw[j]!);
      i = j;
    }

    const target = reached.join === "avenue" ? avenueLine() : typeof reached.join === "number" ? paths[reached.join]!.points : undefined;
    let line: Spot[];
    if (target) {
      const merged = merge(pulled, target, reached.join === "avenue", sound);
      if (!merged) {
        refused.add(reached.join);
        continue;
      }
      line = merged;
    } else {
      const curved = smooth(pulled, false);
      line = sound(curved) ? curved : pulled;
    }
    for (const k of cells) {
      const [x, y] = [(Math.floor(k / WIDTH) - HALF) * CELL, ((k % WIDTH) - HALF) * CELL];
      if (!owners.has(k) && !inOwnBox(x, y)) owners.set(k, index);
    }
    return { points: line, join: reached.join };
  }
}

/** Unreachable on an open scatter. */
function fallback(door: Spot): Path {
  failures++;
  return { points: [door, { x: 0, y: 0 }], join: "square" };
}

/** A newcomer never bends an older path. */
export function pathOf(index: number): Path {
  while (paths.length <= index) paths.push(routeOf(paths.length));
  return paths[index]!;
}

export function needed(slots: Iterable<number>): number[] {
  const seen = new Set<number>();
  const walk = (i: number) => {
    if (seen.has(i)) return;
    seen.add(i);
    const { join } = pathOf(i);
    if (typeof join === "number") walk(join);
  };
  for (const i of slots) walk(i);
  return [...seen].sort((a, b) => a - b);
}
