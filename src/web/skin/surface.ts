import type { Village } from "../../model/village";
import { noise } from "./colors";
import { iso, type Pt } from "./iso";
import { FORGE_YARD, SQUARE_HALF } from "./layout";
import { roadsOf, type Roads, type Spot } from "./roads";

type Ctx = CanvasRenderingContext2D;

/** World pixels: what the camera can see, plus a margin so a stone on the edge is not clipped. */
export interface Viewport {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

type Class = "trail" | "path" | "lane" | "avenue";

const LOOK: Record<Class, { width: number; fill: string; verge: number }> = {
  trail: { width: 6, fill: "rgba(178,150,104,.55)", verge: 9 },
  path: { width: 9, fill: "#c4a877", verge: 12 },
  lane: { width: 17, fill: "#bfa06a", verge: 18 },
  avenue: { width: 36, fill: "#9a9284", verge: 20 },
};

const STONE_STEP = 4.4;
const TONES = ["#b5ab95", "#a39985", "#c4baa4", "#978a77"] as const;
const TONE_CUTS = [0.3, 0.6, 0.85];
const CELL = 0.25;

interface Road {
  kind: Class;
  pts: Pt[];
  door: boolean;
}

/** Flat [x, y, rx, ry] runs; `stones` keep one run per tone so a frame fills each colour once. */
interface Wear {
  roads: Road[];
  grass: number[];
  dirt: number[];
  dark: number[];
  light: number[];
  puddles: number[];
  sheen: number[];
  flags: number[];
  stones: number[][];
  ends: { at: Pt; kind: Class }[];
}

const toneOf = (v: number) => TONE_CUTS.filter((cut) => v >= cut).length;

export function offsetLine(line: readonly Pt[], d: number): Pt[] {
  return line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!;
    const b = line[Math.min(line.length - 1, i + 1)]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / len) * d, p[1] + ((b[0] - a[0]) / len) * d];
  });
}

/** Calls `fn` every `step` pixels along the line, with the unit normal there. */
export function walkLine(line: readonly Pt[], step: number, fn: (x: number, y: number, nx: number, ny: number) => void): void {
  let carried = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!len) continue;
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    while (carried < len) {
      const t = carried / len;
      fn(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, nx, ny);
      carried += step;
    }
    carried -= len;
  }
}

/** Stone centres of one paved rectangle in tiles, one run per tone, jittered so the rows are not ruled. */
export function pave(x0: number, y0: number, w: number, d: number): number[][] {
  const runs: number[][] = TONES.map(() => []);
  for (let i = 0; i < w / CELL; i++) {
    for (let j = 0; j < d / CELL; j++) {
      const x = x0 + i * CELL + CELL / 2 + (noise(i * 7.1 + j * 3.3 + x0) - 0.5) * 0.06;
      const y = y0 + j * CELL + CELL / 2 + (noise(i * 2.9 + j * 8.1 + y0) - 0.5) * 0.06;
      const [px, py] = iso(x, y);
      runs[toneOf(noise(i * 13 + j * 7 + x0 * 3))]!.push(px, py);
    }
  }
  return runs;
}

function spots(line: readonly Spot[]): Pt[] {
  return line.map((p) => iso(p.x, p.y));
}

function cobbleAvenue(line: readonly Pt[], runs: number[][]) {
  const half = LOOK.avenue.width / 2 - 3.5;
  walkLine(line, STONE_STEP, (x, y, nx, ny) => {
    const row = Math.round(x * 0.37 + y * 0.21);
    for (let k = -3; k <= 3; k++) {
      const o = k * STONE_STEP + (row % 2 ? STONE_STEP / 2 : 0) + (noise(x * 0.13 + k) - 0.5) * 0.8;
      if (Math.abs(o) > half) continue;
      runs[toneOf(noise(x * 0.7 + y * 0.3 + k))]!.push(x + nx * o, y + ny * o);
    }
  });
}

function build(roads: Roads): Wear {
  const lines: Road[] = [];
  for (const [a, b] of roads.trails) lines.push({ kind: "trail", pts: spots([a, b]), door: false });
  for (const [a, b] of roads.footpaths) lines.push({ kind: "path", pts: spots([a, b]), door: true });
  for (const lane of roads.lanes) lines.push({ kind: "lane", pts: spots(lane), door: false });
  lines.push({ kind: "avenue", pts: spots(roads.avenue), door: false });

  let n = 1;
  const rnd = () => noise(n++);
  const wear: Wear = { roads: lines, grass: [], dirt: [], dark: [], light: [], puddles: [], sheen: [], flags: [], stones: TONES.map(() => []), ends: [] };
  for (const { kind, pts, door } of lines) {
    const { width } = LOOK[kind];
    const wide = kind === "lane" || kind === "avenue";
    walkLine(pts, wide ? 6 : 9, (x, y, nx, ny) => {
      const side = (rnd() < 0.5 ? -1 : 1) * (width / 2 + 0.5 + rnd() * 2.5);
      (rnd() < 0.6 ? wear.grass : wear.dirt).push(x + nx * side, y + ny * side, 1.8 + rnd() * 2.4, 1 + rnd());
      if (rnd() < 0.5) (rnd() < 0.5 ? wear.dark : wear.light).push(x + (rnd() - 0.5) * width * 0.7, y + (rnd() - 0.5) * width * 0.35);
    });
    if (wide) walkLine(pts, 150, (x, y) => {
      if (rnd() >= 0.4) return;
      const r = 6 + rnd() * 5;
      wear.puddles.push(x, y, r);
      wear.sheen.push(x - r * 0.25, y - 1, r * 0.45, r * 0.15);
    });
    if (door) {
      let placed = 0;
      walkLine(pts, 13, (x, y) => {
        if (placed++ < 4) wear.flags.push(x, y);
      });
    }
    if (kind === "avenue") cobbleAvenue(pts, wear.stones);
    else if (kind !== "lane" && pts.length > 1) wear.ends.push({ at: pts[pts.length - 1]!, kind });
  }
  return wear;
}

const cache = new WeakMap<Roads, Wear>();

function wearOf(roads: Roads): Wear {
  let wear = cache.get(roads);
  if (!wear) cache.set(roads, (wear = build(roads)));
  return wear;
}

const squareStones = pave(-SQUARE_HALF, -SQUARE_HALF, SQUARE_HALF * 2, SQUARE_HALF * 2);
const yardStones = pave(FORGE_YARD.x0, FORGE_YARD.y0, FORGE_YARD.x1 - FORGE_YARD.x0, FORGE_YARD.y1 - FORGE_YARD.y0);

/** Lanes are straight-sample polylines; curving through midpoints hides the facets. */
function trace(ctx: Ctx, pts: readonly Pt[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i]!;
    const [nx, ny] = pts[i + 1]!;
    ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  const last = pts[pts.length - 1]!;
  ctx.lineTo(last[0], last[1]);
}

function stroke(ctx: Ctx, pts: readonly Pt[], width: number, color: string, dash: number[] = []) {
  trace(ctx, pts);
  ctx.setLineDash(dash);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  if (dash.length > 0) ctx.setLineDash([]);
}

/** Fills many small ellipses as one path. A stride of 2 reads centres, 3 adds a radius, 4 adds both radii. */
function stamp(ctx: Ctx, runs: readonly (readonly number[])[], stride: 2 | 3 | 4, at: Viewport, fill: string, rx: number, ry: number, dx = 0, dy = 0) {
  ctx.beginPath();
  for (const run of runs) {
    for (let i = 0; i < run.length; i += stride) {
      const x = run[i]!;
      const y = run[i + 1]!;
      if (x < at.x0 || x > at.x1 || y < at.y0 || y > at.y1) continue;
      const w = stride === 2 ? rx : run[i + 2]!;
      const h = stride === 4 ? run[i + 3]! : stride === 3 ? w * 0.42 : ry;
      ctx.moveTo(x + dx + w, y + dy);
      ctx.ellipse(x + dx, y + dy, w, h, 0, 0, Math.PI * 2);
    }
  }
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawStones(ctx: Ctx, runs: readonly number[][], at: Viewport, lod: boolean) {
  if (!lod) stamp(ctx, runs, 2, at, "rgba(55,45,32,.4)", 6.3, 3.2, 0, 0.7);
  runs.forEach((run, t) => stamp(ctx, [run], 2, at, TONES[t]!, 5.9, 2.9));
  if (!lod) stamp(ctx, runs, 2, at, "rgba(255,255,240,.16)", 2.6, 1.1, -1.3, -0.8);
}

function fillPlot(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, fill: string) {
  ctx.beginPath();
  for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] as const) {
    const [px, py] = iso(x, y);
    if (x === x0 && y === y0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawRoads(ctx: Ctx, wear: Wear, at: Viewport, lod: boolean) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const { kind, pts } of wear.roads) {
    const look = LOOK[kind];
    stroke(ctx, pts, look.width + look.verge, "rgba(70,85,35,.07)");
    stroke(ctx, pts, look.width + look.verge * 0.5, "rgba(95,90,45,.12)");
  }
  for (const kind of ["trail", "path", "lane", "avenue"] as const) {
    for (const road of wear.roads) {
      if (road.kind !== kind) continue;
      const { width, fill } = LOOK[kind];
      const { pts } = road;
      if (kind === "trail") {
        stroke(ctx, pts, width, fill, [10, 5]);
        continue;
      }
      stroke(ctx, pts, width, fill);
      if (kind === "path") stroke(ctx, pts, width * 0.45, "rgba(225,205,160,.35)");
      if (kind === "lane") {
        stroke(ctx, pts, width * 0.5, "rgba(225,205,160,.28)");
        if (!lod) for (const side of [-4, 4]) stroke(ctx, offsetLine(pts, side), 1.5, "rgba(110,85,48,.38)");
      }
      if (kind === "avenue") {
        stroke(ctx, pts, width, "#6d665a");
        drawStones(ctx, wear.stones, at, lod);
        for (const side of [-width / 2 + 1.4, width / 2 - 1.4]) {
          stroke(ctx, offsetLine(pts, side), 3.2, "#d9cfbb");
          stroke(ctx, offsetLine(pts, side + (side < 0 ? -1.4 : 1.4)), 1.2, "rgba(60,50,38,.45)");
        }
      }
    }
  }
  for (const { at: end, kind } of wear.ends) {
    const { width, fill } = LOOK[kind];
    ctx.beginPath();
    ctx.ellipse(end[0], end[1], width * 0.9, width * 0.45, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (lod) return;
  stamp(ctx, [wear.grass], 4, at, "rgba(92,125,55,.55)", 0, 0);
  stamp(ctx, [wear.dirt], 4, at, "rgba(160,130,85,.45)", 0, 0);
  stamp(ctx, [wear.dark], 2, at, "#a89068", 1.2, 0.8);
  stamp(ctx, [wear.light], 2, at, "#efe0bb", 1.2, 0.8);
  stamp(ctx, [wear.puddles], 3, at, "rgba(85,110,125,.55)", 0, 0);
  stamp(ctx, [wear.sheen], 4, at, "rgba(200,225,240,.45)", 0, 0);
  stamp(ctx, [wear.flags], 2, at, "rgba(50,42,32,.35)", 4.6, 2.3, 0, 0.8);
  stamp(ctx, [wear.flags], 2, at, "#b7ad9a", 4.3, 2.1);
}

/** Roads, the cobbled Square and the Forge's yard, drawn live so they stay sharp at any zoom. */
export function drawSurface(ctx: Ctx, village: Village, at: Viewport, lod: boolean): void {
  drawRoads(ctx, wearOf(roadsOf(village)), at, lod);
  const near = SQUARE_HALF + 0.25;
  fillPlot(ctx, -near, -near, near, near, "#7d7262");
  fillPlot(ctx, -SQUARE_HALF, -SQUARE_HALF, SQUARE_HALF, SQUARE_HALF, "#6a604f");
  drawStones(ctx, squareStones, at, lod);
  if (village.workshops.some((w) => w.inForge)) {
    fillPlot(ctx, FORGE_YARD.x0, FORGE_YARD.y0, FORGE_YARD.x1, FORGE_YARD.y1, "#62584a");
    drawStones(ctx, yardStones, at, lod);
  }
}
