import type { Workshop } from "../../model/village";
import { ellipse, fp, seg, solid } from "./buildings";
import { lerp, noise } from "./colors";
import { iso, type Pt } from "./iso";
import { bale, bench, chopBlock, flowerbed, haystack, ladderRack, millstone, sacks, sapling, stall, stonePile, trough, washLine } from "./goods";
import { FORGE_BODY, footprintOf, styleFor } from "./layout";
import type { BlobCaster } from "./shadows";

type Ctx = CanvasRenderingContext2D;

export interface Prop {
  depth: number;
  draw(ctx: Ctx): void;
  /** Where its shadow starts and how far the sun throws it; props without one cast none. */
  cast?: BlobCaster;
  /** The ground it covers in tiles, so a test can keep it off roads, walls and people. */
  foot?: { x0: number; y0: number; x1: number; y1: number };
}

/** A road segment and how far its stroke reaches from the centreline, in tiles. */
export type Stroke = readonly [Pt, Pt, number];

/** What a yard prop must keep off: road strokes and people, and every building body. */
export interface Keep {
  strokes: readonly Stroke[];
  bodies: readonly { x0: number; y0: number; x1: number; y1: number }[];
}

const NO_KEEP: Keep = { strokes: [], bodies: [] };

function gapToPoint(foot: Foot, p: Pt): number {
  return Math.hypot(Math.max(foot.x0 - p[0], 0, p[0] - foot.x1), Math.max(foot.y0 - p[1], 0, p[1] - foot.y1));
}

function pointToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

/** Liang-Barsky: whether any part of the segment lies inside the rectangle. */
function crosses(foot: Foot, a: Pt, b: Pt): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - foot.x0], [dx, foot.x1 - a[0]], [-dy, a[1] - foot.y0], [dy, foot.y1 - a[1]]] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
}

function segmentGap(foot: Foot, a: Pt, b: Pt): number {
  if (crosses(foot, a, b)) return 0;
  const corners: Pt[] = [[foot.x0, foot.y0], [foot.x1, foot.y0], [foot.x0, foot.y1], [foot.x1, foot.y1]];
  return Math.min(gapToPoint(foot, a), gapToPoint(foot, b), ...corners.map((c) => pointToSegment(c, a, b)));
}

const overlaps = (a: Foot, b: Foot, pad: number) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad;

function clearOf(foot: Foot, keep: Keep): boolean {
  return keep.bodies.every((b) => !overlaps(foot, b, 0.05)) && keep.strokes.every(([a, b, pad]) => segmentGap(foot, a, b) >= pad);
}

const casting = (x: number, y: number, reach: number, half: number): BlobCaster => ({ kind: "blob", x, y, reach, half });

function barrel(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px + 1, py, 8, 3.5, "rgba(0,0,0,.25)");
  ctx.fillStyle = "#7d5230";
  ctx.fillRect(px - 7, py - 15, 14, 14);
  ellipse(ctx, px, py - 1, 7, 3.5, "#6b4426");
  ctx.fillStyle = "rgba(0,0,0,.18)";
  ctx.fillRect(px + 1, py - 15, 6, 14);
  ctx.fillStyle = "#3b3b40";
  ctx.fillRect(px - 7, py - 12, 14, 1.6);
  ctx.fillRect(px - 7, py - 5, 14, 1.6);
  ellipse(ctx, px, py - 15, 7, 3.5, "#9a6a3e");
}

function crate(ctx: Ctx, x: number, y: number, lift = 0) {
  solid(ctx, x - 0.2, y - 0.2, lift, 0.4, 0.4, 12, "#b08550");
  ctx.beginPath();
  ctx.strokeStyle = "rgba(60,35,15,.5)";
  ctx.lineWidth = 1;
  seg(ctx, iso(x - 0.2, y + 0.2, lift), iso(x + 0.2, y + 0.2, lift + 12));
  seg(ctx, iso(x + 0.2, y - 0.2, lift), iso(x + 0.2, y + 0.2, lift + 12));
  ctx.stroke();
}

function woodpile(ctx: Ctx, x: number, y: number) {
  solid(ctx, x - 0.45, y - 0.35, 0, 0.9, 0.7, 3, "#7a5a3a");
  ctx.lineCap = "round";
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 4 - row; i++) {
      const yy = y - 0.28 + i * 0.15 + row * 0.075;
      const z = 6 + row * 4.2;
      const a0 = iso(x - 0.42, yy, z);
      const a1 = iso(x + 0.02, yy, z);
      ctx.strokeStyle = "#7a5030";
      ctx.lineWidth = 4.4;
      ctx.beginPath();
      ctx.moveTo(a0[0], a0[1]);
      ctx.lineTo(a1[0], a1[1]);
      ctx.stroke();
      ellipse(ctx, a1[0], a1[1], 2.2, 2.2, "#e0bb84");
    }
  }
}

function drawBush(ctx: Ctx, x: number, y: number, s: number, berries: boolean) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px + 1, py, 9 * s, 3.5 * s, "rgba(20,30,10,.28)");
  ellipse(ctx, px + 2 * s, py - 5 * s, 7 * s, 5.5 * s, "#2f6127");
  ellipse(ctx, px - 3 * s, py - 6 * s, 6 * s, 5 * s, "#3b7631");
  ellipse(ctx, px + 1 * s, py - 9 * s, 5.5 * s, 4.5 * s, "#4a8a3c");
  if (berries) for (let i = 0; i < 4; i++) ellipse(ctx, px + (noise(i + x) - 0.5) * 10 * s, py - 5 * s - noise(i * 2 + y) * 6 * s, 1.2, 1.2, "#e8506a");
}

function cart(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px, py, 13, 4, "rgba(0,0,0,.25)");
  ctx.fillStyle = "#c89a5c";
  ctx.beginPath();
  ctx.roundRect(px - 10, py - 23, 9, 8, 1.5);
  ctx.roundRect(px, py - 22, 8, 7, 1.5);
  ctx.fill();
  ctx.fillStyle = "#8a5d38";
  ctx.beginPath();
  ctx.roundRect(px - 12, py - 15, 22, 9, 2);
  ctx.fill();
  ellipse(ctx, px - 1, py - 4, 5, 5, "#3b2616");
  ellipse(ctx, px - 1, py - 4, 1.6, 1.6, "#b08a5a");
  ctx.strokeStyle = "#5a3b24";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px - 12, py - 12);
  ctx.lineTo(px - 19, py - 9);
  ctx.stroke();
}

function stump(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px + 1, py, 6, 2.6, "rgba(0,0,0,.25)");
  ctx.fillStyle = "#6b4426";
  ctx.fillRect(px - 4.5, py - 6, 9, 6);
  ellipse(ctx, px, py - 6, 4.5, 2.2, "#d9b27a");
}

function boulder(ctx: Ctx, x: number, y: number) {
  solid(ctx, x - 0.3, y - 0.25, 0, 0.6, 0.5, 11, "#8f8a80");
  solid(ctx, x - 0.15, y - 0.1, 11, 0.3, 0.25, 5, "#a39e94");
}

function fence(ctx: Ctx, a: Pt, b: Pt) {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.55));
  for (let i = 0; i <= n; i++) solid(ctx, lerp(a[0], b[0], i / n) - 0.03, lerp(a[1], b[1], i / n) - 0.03, 0, 0.06, 0.06, 11, "#7a5a3a");
  ctx.strokeStyle = "#8a6a46";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  seg(ctx, iso(a[0], a[1], 5), iso(b[0], b[1], 5));
  seg(ctx, iso(a[0], a[1], 9), iso(b[0], b[1], 9));
  ctx.stroke();
}

function hedge(ctx: Ctx, x: number, y: number, d: number) {
  solid(ctx, x, y, 0, 0.36, d, 9, "#35662b");
  const [tx, ty] = iso(x + 0.18, y + 0.15, 9);
  ctx.fillStyle = "rgba(200,240,150,.18)";
  ctx.fillRect(tx - 2, ty - 1, 4, 1.2);
}

function picket(ctx: Ctx, a: Pt, b: Pt) {
  const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5);
  for (let i = 0; i <= n; i++) solid(ctx, lerp(a[0], b[0], i / n) - 0.03, lerp(a[1], b[1], i / n) - 0.03, 0, 0.06, 0.06, 10, "#e9e2d0");
  ctx.strokeStyle = "#ddd5c0";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  seg(ctx, iso(a[0], a[1], 4.5), iso(b[0], b[1], 4.5));
  seg(ctx, iso(a[0], a[1], 8.5), iso(b[0], b[1], 8.5));
  ctx.stroke();
}

export interface Foot {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function stand(props: Prop[], foot: Foot, draw: (ctx: Ctx) => void, reach = 0.35, half = 4) {
  const x = (foot.x0 + foot.x1) / 2;
  const y = (foot.y0 + foot.y1) / 2;
  props.push({ depth: x + y, draw, foot, cast: casting(x, y, reach, half) });
}

const rel = (rx: number, ry: number): Foot => ({ x0: -rx, y0: -ry, x1: rx, y1: ry });

/** Where a prop goes when its own spot is taken: the nearest free ground first, so it stays by the same wall. */
const RELOCATIONS: readonly Pt[] = [[0, 0] as Pt].concat(
  Array.from({ length: 22 }, (_, ring) => {
    const r = 0.25 * (ring + 1);
    const n = 8 + ring * 2;
    return Array.from({ length: n }, (_, i): Pt => [Math.cos((i / n) * Math.PI * 2 + ring * 0.7) * r, Math.sin((i / n) * Math.PI * 2 + ring * 0.7) * r]);
  }).flat(),
);

export interface Plan {
  props: Prop[];
  /** Props that no ground in the yard could hold, so none is ever dropped without being counted. */
  dropped: number;
}

/**
 * Places each prop on the nearest ground in `bounds` that keeps off roads, bodies, people and the props already
 * standing in `taken`, which every yard shares so neighbours never overlap.
 */
function placer(bounds: Foot, keep: Keep, taken: Foot[]) {
  const local: Keep = {
    strokes: keep.strokes.filter(([a, b, pad]) => segmentGap(bounds, a, b) < pad),
    bodies: keep.bodies.filter((b) => overlaps(bounds, b, 0.05)),
  };
  const near = taken.filter((t) => overlaps(bounds, t, 0));
  const plan: Plan = { props: [], dropped: 0 };
  const free = (foot: Foot) =>
    foot.x0 >= bounds.x0 && foot.y0 >= bounds.y0 && foot.x1 <= bounds.x1 && foot.y1 <= bounds.y1 && clearOf(foot, local) && !near.some((t) => overlaps(foot, t, 0.05));
  const claim = (foot: Foot, draw: (ctx: Ctx) => void, reach?: number, half?: number) => {
    near.push(foot);
    taken.push(foot);
    stand(plan.props, foot, draw, reach, half);
  };
  const put = (x: number, y: number, size: Foot, draw: (ctx: Ctx, x: number, y: number) => void, reach?: number, half?: number) => {
    for (const [dx, dy] of RELOCATIONS) {
      const ax = x + dx;
      const ay = y + dy;
      const foot = { x0: ax + size.x0, y0: ay + size.y0, x1: ax + size.x1, y1: ay + size.y1 };
      if (!free(foot)) continue;
      claim(foot, (ctx) => draw(ctx, ax, ay), reach, half);
      return;
    }
    plan.dropped++;
  };
  /**
   * All or nothing, moved as one and never far: a hedge slid off its wall, or half a fence, would read as litter.
   * An ornament that fits nowhere is not a stocked prop, so it never counts as dropped.
   */
  const fix = (parts: { foot: Foot; draw: (ctx: Ctx, dx: number, dy: number) => void; reach?: number; half?: number }[], slack = 0) => {
    for (const [dx, dy] of RELOCATIONS) {
      if (Math.hypot(dx, dy) > slack) continue;
      const feet = parts.map(({ foot }) => ({ x0: foot.x0 + dx, y0: foot.y0 + dy, x1: foot.x1 + dx, y1: foot.y1 + dy }));
      if (!feet.every(free)) continue;
      parts.forEach((p, i) => claim(feet[i]!, (ctx) => p.draw(ctx, dx, dy), p.reach, p.half));
      return true;
    }
    return false;
  };
  return { plan, put, fix };
}

/** The front stays clear for the people standing there; a bigger tier and each style add their own props. */
export function yardProps(workshop: Workshop, keep: Keep = NO_KEEP, taken: Foot[] = []): Prop[] {
  return yardPlan(workshop, keep, taken).props;
}

export function yardPlan(workshop: Workshop, keep: Keep = NO_KEEP, taken: Foot[] = []): Plan {
  const f = footprintOf(workshop);
  const { x: px, y: py } = workshop.plot;
  const { plan, put, fix } = placer({ x0: px - 6.5, y0: py - 5, x1: px + 6.5, y1: py + 6.5 }, keep, taken);
  const kind = styleFor(workshop).kind;
  const right = f.x + f.w + 0.7;
  const left = f.x - 0.9;
  const grown = workshop.tier !== "cabin";
  const hall = workshop.tier === "hall";
  const bush = (s: number, berries: boolean) => (ctx: Ctx, x: number, y: number) => drawBush(ctx, x, y, s, berries);
  // The big pieces go first: small ones fit leftover ground, a cart or a stall only fits what is still whole.
  if (hall) {
    fix([{ foot: { x0: f.x - 0.62, y0: f.y + 0.15, x1: f.x - 0.26, y1: f.y + f.d + 0.05 }, draw: (ctx) => hedge(ctx, f.x - 0.62, f.y + 0.15, f.d - 0.1), reach: 0.3, half: 6 }]);
    const rail = (a: Pt, b: Pt) => (ctx: Ctx, dx: number, dy: number) => picket(ctx, [a[0] + dx, a[1] + dy], [b[0] + dx, b[1] + dy]);
    // Lanes often run past the east-back corner, so the fence falls back to the west-back one, mirrored.
    const corner = (cx: number, cy: number, s: 1 | -1) => {
      const [x0, x1] = s > 0 ? [cx - 1.5, cx + 0.05] : [cx - 0.05, cx + 1.5];
      return fix(
        [
          { foot: { x0, y0: cy - 0.05, x1, y1: cy + 0.05 }, draw: rail([cx - 1.45 * s, cy], [cx, cy]), reach: 0.2, half: 3 },
          { foot: { x0: cx - 0.05, y0: cy + 0.1, x1: cx + 0.05, y1: cy + 1.9 }, draw: rail([cx, cy + 0.15], [cx, cy + 1.9]), reach: 0.2, half: 3 },
        ],
        2.5,
      );
    };
    corner(f.x + f.w + 3.25, f.y - 0.5, 1) || corner(f.x - 1.2, f.y - 0.5, -1);
    put(f.x + f.w + 2, f.y + f.d * 0.95, rel(0.75, 0.5), cart);
    if (kind === "house" || kind === "hall") {
      put(f.x + f.w * 0.1, f.y - 1.6, { x0: 0, y0: -0.1, x1: 1.7, y1: 1.1 }, (ctx, x, y) => stall(ctx, x, y, 1.6, 1, "#3f7d6b", true), 0.5, 18);
    }
  }
  put(left, f.y + f.d * 0.55, rel(0.5, 0.4), woodpile, 0.2, 5);
  put(right, f.y + f.d * 0.3, { x0: -0.25, y0: -0.25, x1: 0.25, y1: 0.75 }, (ctx, x, y) => {
    crate(ctx, x, y);
    crate(ctx, x, y + 0.5);
  });
  put(right + 0.1, f.y + f.d * 0.85, rel(0.4, 0.35), chopBlock, 0.2, 6);
  if (!grown) {
    put(left - 0.2, f.y + 0.3, rel(0.4, 0.4), bush(0.9, false), 0.35, 6);
    return plan;
  }
  switch (kind) {
    case "mill":
      put(right - 0.1, f.y + f.d * 0.78, rel(0.5, 0.35), sacks, 0.3, 9);
      put(left - 0.2, f.y + 0.4, rel(0.45, 0.4), millstone, 0.2, 8);
      break;
    case "tower":
      put(right - 0.1, f.y + f.d * 0.78, rel(0.55, 0.45), stonePile, 0.3, 7);
      put(left - 0.2, f.y + 0.4, rel(0.3, 0.3), barrel);
      put(left - 0.5, f.y + f.d * 0.2, rel(0.35, 0.3), ladderRack, 0.2, 14);
      break;
    case "barn":
      put(right + 0.3, f.y + f.d * 0.8, rel(0.5, 0.3), trough, 0.2, 7);
      put(left - 0.5, f.y + 0.5, rel(0.8, 0.5), haystack, 0.5, 18);
      put(right + 0.2, f.y + 0.1, rel(0.35, 0.25), (ctx, x, y) => bale(ctx, x, y), 0.2, 5);
      break;
    default:
      put(right - 0.1, f.y + f.d * 0.78, rel(0.3, 0.3), barrel);
      put(left - 0.2, f.y + 0.3, rel(0.4, 0.4), bush(1, true), 0.35, 6);
  }
  put(f.x - 1.5, f.y + 0.9, { x0: -0.1, y0: -0.05, x1: 0.1, y1: f.d - 0.75 }, (ctx, x, y) => fence(ctx, [x, y], [x, y + f.d - 0.8]), 0.25, 3);
  put(f.x - 1.5, f.y + f.d + 0.1, { x0: -0.05, y0: -0.1, x1: 1.25, y1: 0.1 }, (ctx, x, y) => fence(ctx, [x, y], [x + 1.2, y]), 0.25, 3);
  put(f.x + f.w * 0.3, f.y + f.d + 0.45, rel(0.55, 0.35), flowerbed, 0.25, 7);
  put(right + 0.9, f.y + f.d * 0.55, rel(0.75, 0.3), washLine, 0.2, 12);
  put(f.x + f.w + 1.4, f.y - 0.6, rel(0.35, 0.3), sapling, 0.45, 8);
  if (hall) {
    put(f.x + f.w + 0.9, f.y + 0.1, rel(0.4, 0.35), bush(1.1, false), 0.35, 6);
    put(f.x - 0.4, f.y + f.d + 0.7, rel(0.55, 0.3), bench, 0.25, 6);
    put(f.x - 1.4, f.y - 0.5, rel(0.35, 0.3), sapling, 0.45, 8);
    put(right + 1.3, f.y + f.d * 0.15, { x0: -0.25, y0: -0.25, x1: 0.25, y1: 0.25 }, (ctx, x, y) => crate(ctx, x, y, 0), 0.2, 4);
    put(f.x + f.w * 0.55, f.y + f.d + 1.5, rel(0.45, 0.35), flowerbed, 0.25, 7);
  }
  return plan;
}

export function forgeProps(keep: Keep = NO_KEEP, taken: Foot[] = []): Prop[] {
  return forgePlan(keep, taken).props;
}

export function forgePlan(keep: Keep = NO_KEEP, taken: Foot[] = []): Plan {
  const { x, y, w, d } = FORGE_BODY;
  const { plan, put } = placer({ x0: x - 2.4, y0: y - 1.6, x1: x + w, y1: y + d + 1.6 }, keep, taken);
  put(x - 1, y + 1.1, rel(0.5, 0.4), woodpile, 0.2, 5);
  put(x - 1, y + 2.5, rel(0.4, 0.4), chopBlock, 0.2, 6);
  put(x + 2.45, y - 0.8, rel(0.3, 0.3), barrel);
  put(x + 3.7, y - 0.8, { x0: -0.25, y0: -0.2, x1: 0.25, y1: 0.5 }, (ctx, cx, cy) => {
    crate(ctx, cx, cy);
    crate(ctx, cx, cy, 12);
  });
  put(x + 1.2, y + d + 0.6, rel(0.55, 0.45), stonePile, 0.3, 7);
  put(x + 3.7, y + d + 0.8, rel(0.5, 0.35), sacks, 0.3, 9);
  return plan;
}

function disc(ctx: Ctx, cx: number, cy: number, r: number, fill: string) {
  const pts: Pt[] = Array.from({ length: 28 }, (_, i) => iso(cx + Math.cos((i / 28) * Math.PI * 2) * r, cy + Math.sin((i / 28) * Math.PI * 2) * r));
  fp(ctx, pts, fill);
}

function field(ctx: Ctx, x: number, y: number, w: number, d: number, ripe: boolean) {
  fp(ctx, [iso(x, y), iso(x + w, y), iso(x + w, y + d), iso(x, y + d)], "#7d5e36");
  ctx.lineCap = "round";
  for (let i = 0.18; i < w; i += 0.3) {
    ctx.strokeStyle = "#5f4426";
    ctx.lineWidth = 5;
    ctx.beginPath();
    seg(ctx, iso(x + i, y + 0.15), iso(x + i, y + d - 0.15));
    ctx.stroke();
    ctx.strokeStyle = ripe ? "#d1b24c" : "#8fb14a";
    ctx.lineWidth = 3;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    seg(ctx, iso(x + i, y + 0.15, 2), iso(x + i, y + d - 0.15, 2));
    ctx.stroke();
    ctx.setLineDash([]);
  }
  fence(ctx, [x - 0.2, y - 0.2], [x + w + 0.2, y - 0.2]);
  fence(ctx, [x - 0.2, y - 0.2], [x - 0.2, y + d + 0.2]);
  fence(ctx, [x - 0.2, y + d + 0.2], [x + w + 0.2, y + d + 0.2]);
  fence(ctx, [x + w + 0.2, y - 0.2], [x + w + 0.2, y + d + 0.2]);
}

export type SceneryKind = "field" | "stump" | "boulder" | "bush";

export interface Scenery {
  kind: SceneryKind;
  x: number;
  y: number;
}

type Box = { x0: number; y0: number; x1: number; y1: number };

const SPAN: Record<SceneryKind, number> = { field: 3.2, stump: 0.5, boulder: 0.6, bush: 0.6 };

const POCKET_CLEAR = 4.5;
const FIELD_REACH = 6;
const SCENERY_INSET = 3;
/** A field is fenced, so it only has to keep off the spots gatherers stand on around a pocket. */
const FIELD_POCKET_CLEAR = 2;

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

function around(seed: number, reach: number): Pt {
  const angle = noise(seed * 2.17 + 1) * Math.PI * 2;
  const dist = 11 + noise(seed * 5.31 + 2) * Math.max(1, reach - 11);
  return [Math.cos(angle) * dist, Math.sin(angle) * dist];
}

/** A field is tended from the road, so it sits just off one rather than out in the forest. */
function besideRoad(roads: readonly (readonly [Pt, Pt])[], seed: number, span: number): Pt {
  if (roads.length === 0) return [0, 0];
  const [a, b] = roads[Math.floor(noise(seed * 2.17 + 1) * roads.length)]!;
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const t = noise(seed * 5.31 + 2);
  const off = (span + 1.3 + noise(seed * 3.7 + 4) * FIELD_REACH) * (noise(seed * 1.9 + 6) < 0.5 ? -1 : 1);
  return [a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / len) * off, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / len) * off];
}

export function sceneryPlan(radius: number, clear: readonly Box[], roads: readonly (readonly [Pt, Pt])[], sites: readonly Pt[], plotCount: number): Scenery[] {
  const want: [SceneryKind, number][] = [
    ["field", Math.min(8, 2 + Math.floor(plotCount / 3))],
    ["stump", 6],
    ["boulder", 6],
    ["bush", 8],
  ];
  const placed: Scenery[] = [];
  let seed = 0;
  for (const [kind, count] of want) {
    let made = 0;
    for (let tries = 0; made < count && tries < (kind === "field" ? 400 : 80); tries++, seed++) {
      const span = SPAN[kind];
      const reach = radius - SCENERY_INSET;
      const [x, y] = kind === "field" ? besideRoad(roads, seed, span) : around(seed, reach);
      if (kind === "field" && Math.max(Math.abs(x), Math.abs(y)) > reach) continue;
      if (clear.some((b) => x + span > b.x0 && x - span < b.x1 && y + span > b.y0 && y - span < b.y1)) continue;
      if (roads.some(([a, b]) => distToSegment([x, y], a, b) < span + 1.2)) continue;
      if (sites.some((site) => Math.hypot(site[0] - x, site[1] - y) < span + (kind === "field" ? FIELD_POCKET_CLEAR : POCKET_CLEAR))) continue;
      if (placed.some((o) => Math.hypot(o.x - x, o.y - y) < SPAN[o.kind] + span + 1)) continue;
      placed.push({ kind, x, y });
      made++;
    }
  }
  return placed;
}

export function sceneryProp(item: Scenery, index: number): Prop {
  const { kind, x, y } = item;
  const draw = (ctx: Ctx) => {
    if (kind === "field") field(ctx, x - 1.2, y - 1.3, 2.4, 2.6, index % 2 === 0);
    else if (kind === "stump") stump(ctx, x, y);
    else if (kind === "boulder") boulder(ctx, x, y);
    else drawBush(ctx, x, y, 1, index % 3 === 0);
  };
  const cast = kind === "field" ? undefined : kind === "boulder" ? casting(x, y, 0.4, 7) : kind === "stump" ? casting(x, y, 0.25, 3.5) : casting(x, y, 0.35, 6);
  return { depth: kind === "field" ? x + y - 3 : x + y, draw, cast };
}

export function drawClearing(ctx: Ctx, at: { x: number; y: number }, half: number) {
  disc(ctx, at.x, at.y, half, "#a08c62");
  disc(ctx, at.x, at.y, half * 0.66, "#b09b6e");
}

const tentOf = (at: { x: number; y: number }) => ({ x: at.x - 1.6, y: at.y - 1.2, w: 2.6, d: 1.8 });
/** Taller than the ridge, as the prototype's tent pick is, so the guy ropes and the flap count too. */
const TENT_PICK_H = 48;

export function campOutline(at: { x: number; y: number }): Pt[] {
  const { x, y, w, d } = tentOf(at);
  const h = TENT_PICK_H;
  return [iso(x, y, h), iso(x + w, y, h), iso(x + w, y, 0), iso(x + w, y + d, 0), iso(x, y + d, 0), iso(x, y + d, h)];
}

export function campProps(at: { x: number; y: number }, now: number): Prop[] {
  const tent = tentOf(at);
  const fire = { x: at.x + 0.8, y: at.y + 0.6 };
  const tentDraw = (ctx: Ctx) => {
    const { x, y, w, d } = tent;
    const r1 = iso(x, y + d / 2, 40);
    const r2 = iso(x + w, y + d / 2, 40);
    fp(ctx, [iso(x + w, y), iso(x + w, y + d), r2], "#9c7a4b", "rgba(40,25,10,.5)");
    fp(ctx, [iso(x, y + d), iso(x + w, y + d), r2, r1], "#d9b98a", "rgba(40,25,10,.5)");
    ctx.save();
    ctx.beginPath();
    for (const p of [iso(x, y + d), iso(x + w, y + d), r2, r1]) ctx.lineTo(p[0], p[1]);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = "rgba(170,70,40,.45)";
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let i = 0.3; i < w; i += 0.6) seg(ctx, iso(x + i, y + d), iso(x + i, y + d / 2, 40));
    ctx.stroke();
    ctx.restore();
    fp(ctx, [iso(x + w / 2 - 0.35, y + d), iso(x + w / 2 + 0.35, y + d), iso(x + w / 2, y + d * 0.6, 30)], "#3b2616");
    ctx.strokeStyle = "#5b3a1e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    seg(ctx, r1, [r1[0] - 6, r1[1] - 8]);
    seg(ctx, r2, [r2[0] + 6, r2[1] - 8]);
    ctx.stroke();
  };
  const fireDraw = (ctx: Ctx) => {
    const [fx, fy] = iso(fire.x, fire.y);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ellipse(ctx, fx + Math.cos(a) * 13, fy + Math.sin(a) * 6.5, 4, 2.4, "#7d756b");
    }
    ctx.fillStyle = "#4a2f1b";
    ctx.fillRect(fx - 9, fy - 3, 18, 3);
    for (let i = 0; i < 3; i++) {
      const h = 12 + Math.sin(now / 90 + i * 2) * 4;
      ctx.beginPath();
      ctx.moveTo(fx - 7 + i * 5, fy);
      ctx.quadraticCurveTo(fx - 5 + i * 5, fy - h * 0.6, fx - 3.5 + i * 5, fy - h);
      ctx.quadraticCurveTo(fx - 2 + i * 5, fy - h * 0.5, fx + i * 5, fy);
      ctx.fillStyle = i === 1 ? "#ffd35a" : "#ff8a1f";
      ctx.fill();
    }
  };
  return [
    { depth: tent.x + tent.y + 0.6, draw: tentDraw },
    { depth: fire.x + fire.y, draw: fireDraw },
    { depth: at.x + at.y + 1.2, draw: (ctx) => crate(ctx, at.x - 0.2, at.y + 1.8) },
    { depth: at.x + at.y + 1.6, draw: (ctx) => woodpile(ctx, at.x + 1.8, at.y - 0.4) },
  ];
}
