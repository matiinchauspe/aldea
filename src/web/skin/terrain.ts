import { sitesInUse, spotOf, type Pocket } from "../../model/pockets";
import type { Village } from "../../model/village";
import { noise } from "./colors";
import type { GroundFrame } from "./ground";
import { iso, type Pt } from "./iso";
import { FORGE_BODY, footprintOf, islandRadius, keepClear, type Footprint } from "./layout";
import { sceneryPlan, type Scenery } from "./props";
import { groundFeatures } from "./roads";
import { campsOf } from "./camps";
import { shoreAt, sitesOf, type Ground, type Lake, type Quarry } from "./sites";

const SOIL_DEPTH = 34;
const GRASS = ["#7ba84d", "#70a046", "#5f8c3b"];
const LEAF = ["#2f6127", "#3b7631", "#4a8a3c", "#5c9c48"];
const FLOWERS = ["#fff7d6", "#ffd84a", "#f29bb5", "#c6b6ff", "#ff9a6b"];

type Ctx = CanvasRenderingContext2D;

function ellipse(ctx: Ctx, p: Pt, rx: number, ry: number, fill: string) {
  ctx.beginPath();
  ctx.ellipse(p[0], p[1], rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function polygon(ctx: Ctx, pts: Pt[], fill: string | CanvasGradient, stroke?: string, lw = 1) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

function distToSegment(px: number, py: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len));
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy);
}

function tree(ctx: Ctx, x: number, y: number, size: number, kind: number) {
  const [px, py] = iso(x, y);
  ctx.beginPath();
  ctx.ellipse(px + 2, py, 12 * size, 5 * size, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(20,30,10,.25)";
  ctx.fill();
  ctx.fillStyle = "#5a3b24";
  ctx.fillRect(px - 2 * size, py - 12 * size, 4 * size, 12 * size);
  if (kind % 2 === 0) {
    for (let i = 0; i < 3; i++) {
      const w = (15 - i * 3.4) * size;
      const base = py - (8 + i * 11) * size;
      polygon(ctx, [[px - w, base], [px + w, base], [px, base - 22 * size]], i % 2 ? "#2f6a35" : "#27582b");
    }
  } else {
    for (let i = 0; i < LEAF.length; i++) {
      ellipse(ctx, [px + (i % 2 ? 5 : -5) * size, py - (22 + i * 4) * size], (12 - i) * size, (10 - i * 0.7) * size, LEAF[i]!);
    }
  }
}

export function paintSoil(ctx: Ctx, R: number): void {
  const [c, b, a] = [iso(R, -R), iso(R, R), iso(-R, R)];
  polygon(ctx, [a, b, [b[0], b[1] + SOIL_DEPTH], [a[0], a[1] + SOIL_DEPTH]], "#6a4a2e");
  polygon(ctx, [b, c, [c[0], c[1] + SOIL_DEPTH], [b[0], b[1] + SOIL_DEPTH]], "#4f361f");
  ctx.strokeStyle = "rgba(0,0,0,.18)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let s = 10; s < SOIL_DEPTH; s += 9) {
    ctx.moveTo(a[0], a[1] + s);
    ctx.lineTo(b[0], b[1] + s);
    ctx.lineTo(c[0], c[1] + s);
  }
  ctx.stroke();
}

 /**
  * Roads, the Square and buildings are drawn live over it, so zooming in never shows a soft, upscaled road.
  */
export function paintGround(ctx: Ctx, frame: GroundFrame, radius: number, village: Village, fields: readonly { x: number; y: number }[]): void {
  const R = radius;
  ctx.setTransform(frame.scale, 0, 0, frame.scale, -frame.x * frame.scale, -frame.y * frame.scale);
  const top: Pt[] = [iso(-R, -R), iso(R, -R), iso(R, R), iso(-R, R)];
  const [t, , b] = top as [Pt, Pt, Pt, Pt];

  paintSoil(ctx, R);

  const grass = ctx.createLinearGradient(0, t[1], 0, b[1]);
  grass.addColorStop(0, GRASS[0]!);
  grass.addColorStop(0.5, GRASS[1]!);
  grass.addColorStop(1, GRASS[2]!);
  polygon(ctx, top, grass);

  ctx.save();
  ctx.beginPath();
  top.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.clip();

  const area = (2 * R * 2 * R) / 1600;
  const at = (seed: number): Pt => iso((noise(seed) * 2 - 1) * R, (noise(seed * 1.37 + 9) * 2 - 1) * R);
  for (let i = 0; i < 10 * area; i++) {
    const [px, py] = at(i + 3000);
    const rx = 120 + noise(i + 3500) * 220;
    const ry = rx * 0.5;
    const lit = ctx.createRadialGradient(px - rx * 0.3, py - ry * 0.35, 4, px, py, rx);
    lit.addColorStop(0, "rgba(255,250,200,.09)");
    lit.addColorStop(0.55, "rgba(255,250,200,.02)");
    lit.addColorStop(1, "rgba(255,250,200,0)");
    ctx.fillStyle = lit;
    ctx.beginPath();
    ctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    const dim = ctx.createRadialGradient(px + rx * 0.35, py + ry * 0.4, 4, px + rx * 0.2, py + ry * 0.25, rx * 0.8);
    dim.addColorStop(0, "rgba(25,45,10,.11)");
    dim.addColorStop(1, "rgba(25,45,10,0)");
    ctx.fillStyle = dim;
    ctx.beginPath();
    ctx.ellipse(px + rx * 0.2, py + ry * 0.25, rx * 0.8, ry * 0.8, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const tones = ["rgba(95,140,60,.10)", "rgba(135,175,85,.09)", "rgba(65,105,42,.11)", "rgba(160,170,90,.07)"];
  for (let i = 0; i < 160 * area; i++) {
    const r = 30 + noise(i + 500) * 140;
    ellipse(ctx, at(i + 1000), r, r * 0.5, tones[i % 4]!);
  }
  for (let i = 0; i < 55 * area; i++) {
    const [px, py] = at(i + 4000);
    const r = 12 + noise(i + 4500) * 26;
    ellipse(ctx, [px, py], r, r * 0.5, "rgba(196,178,110,.20)");
    for (let j = 0; j < 8; j++) ellipse(ctx, [px + (noise(i * 11 + j) - 0.5) * r * 1.4, py + (noise(i * 13 + j) - 0.5) * r * 0.7], 2 + noise(i + j * 3) * 3, 1.2 + noise(i + j * 5) * 1.5, "rgba(205,190,125,.35)");
  }
  const depth = forestDepth(R, village, fields);
  for (let i = 0; i < 1400 * area; i++) {
    const x = (noise(i + 11000) * 2 - 1) * R;
    const y = (noise(i * 1.37 + 11500) * 2 - 1) * R;
    const t = depth(x, y);
    if (t > 0) ellipse(ctx, iso(x, y), 20, 10, `rgba(28,52,18,${(0.22 * t).toFixed(3)})`);
  }
  for (let i = 0; i < 700 * area; i++) ellipse(ctx, at(i + 2000), 5 + noise(i) * 8, 2.5 + noise(i + 7) * 4, "rgba(45,85,30,.16)");
  const tufts = Math.min(30000, 9000 * area);
  const blades = ["#5a8636", "#86b558", "#6c9a42", "#9bc067"];
  ctx.lineWidth = 1;
  for (let i = 0; i < tufts; i++) {
    const [px, py] = at(i + 5000);
    const h = noise(i + 3) < 0.08 ? 6 : 3;
    ctx.strokeStyle = blades[i % 4]!;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px - 1.5, py - h - noise(i + 4) * 2);
    ctx.moveTo(px, py);
    ctx.lineTo(px + 1.5, py - h - noise(i + 5) * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 900 * area; i++) {
    const [px, py] = at(i + 7000);
    for (let k = 0; k < 3; k++) ellipse(ctx, [px + [-1.4, 1.4, 0][k]!, py - (k === 2 ? 1.2 : 0)], 1.3, 1, "rgba(110,165,85,.75)");
  }
  for (let i = 0; i < 130 * area; i++) {
    const [px, py] = at(i + 9000);
    const color = FLOWERS[i % FLOWERS.length]!;
    for (let j = 0; j < 6 + noise(i) * 9; j++) {
      const q: Pt = [px + (noise(i * 31 + j) - 0.5) * 24, py + (noise(i * 17 + j) - 0.5) * 12];
      ellipse(ctx, [q[0], q[1] + 0.8], 1.1, 0.6, "#3f7a2f");
      ellipse(ctx, q, 1.4, 1.1, color);
    }
  }
  ctx.restore();
  polygon(ctx, top, "rgba(0,0,0,0)", "#4c7a2c", 3);

  paintGrounding(ctx, village, frame.scale);
  paintForest(ctx, R, village, fields);
}

const plot = (f: Pick<Footprint, "x" | "y" | "w" | "d">, pad: number): Pt[] => [
  iso(f.x - pad, f.y - pad),
  iso(f.x + f.w + pad, f.y - pad),
  iso(f.x + f.w + pad, f.y + f.d + pad),
  iso(f.x - pad, f.y + f.d + pad),
];

function paintGrounding(ctx: Ctx, village: Village, scale: number) {
  const homes = village.workshops.filter((w) => !w.inForge);
  const bodies: Footprint[] = homes.map(footprintOf);
  if (village.workshops.some((w) => w.inForge)) bodies.push(FORGE_BODY);
  ctx.save();
  // Canvas filters blur in canvas pixels, so scale the 6 world px.
  ctx.filter = `blur(${6 * scale}px)`;
  for (const f of bodies) polygon(ctx, plot(f, 0.35), "rgba(20,25,10,.32)");
  ctx.restore();
  for (const f of homes.map(footprintOf)) {
    const right = f.x + f.w + 0.7;
    ellipse(ctx, iso(right + 0.4, f.y + f.d * 0.35), 34, 16, "rgba(130,100,60,.38)");
    ellipse(ctx, iso(right + 0.3, f.y + f.d * 0.85), 30, 14, "rgba(130,100,60,.38)");
    ellipse(ctx, iso(f.x - 0.9, f.y + f.d * 0.55), 24, 11, "rgba(130,100,60,.30)");
  }
  for (const f of bodies) polygon(ctx, plot(f, 0.15), "#8b7e6b", "rgba(0,0,0,.25)");
  for (const w of homes) {
    if (w.tier === "cabin") continue;
    const f = footprintOf(w);
    const mid = f.x + f.w / 2;
    let seed = Math.round(f.x * 97 + f.y * 31);
    for (const [u0, u1] of [[f.x + 0.15, mid - 0.55], [mid + 0.55, f.x + f.w - 0.15]] as const) {
      if (u1 - u0 < 0.4) continue;
      polygon(ctx, [iso(u0, f.y + f.d + 0.14), iso(u1, f.y + f.d + 0.14), iso(u1, f.y + f.d + 0.52), iso(u0, f.y + f.d + 0.52)], "#5a3d26", "rgba(0,0,0,.25)");
      for (let k = 0; k < (u1 - u0) * 10; k++) {
        const q = iso(u0 + noise(seed++) * (u1 - u0), f.y + f.d + 0.2 + noise(seed++) * 0.28);
        ellipse(ctx, q, 1.4, 0.7, "#3f7a2f");
        ellipse(ctx, [q[0], q[1] - 1.6], 1.6, 1.3, FLOWERS[Math.floor(noise(seed++) * FLOWERS.length)]!);
      }
    }
  }
}

export interface Tree {
  x: number;
  y: number;
  size: number;
  kind: number;
}

// The meadow reaches this far past the village before the trees close in, as the prototype's clearing does.
const FOREST_NEAR = 5.5;
const FOREST_FAR = 7.5;
/** Close enough that the far ground reads as one canopy, as the prototype packs it. */
const FOREST_STEP = 1.05;

function reachGrid(R: number, clear: readonly { x0: number; y0: number; x1: number; y1: number }[], roads: readonly [Pt, Pt][], points: readonly Pt[]) {
  const size = Math.ceil(2 * R) + 1;
  const d = new Float32Array(size * size).fill(Infinity);
  const mark = (x: number, y: number) => {
    const i = Math.round(x + R);
    const j = Math.round(y + R);
    if (i >= 0 && j >= 0 && i < size && j < size) d[j * size + i] = 0;
  };
  for (const b of clear) for (let x = Math.ceil(b.x0); x <= b.x1; x++) for (let y = Math.ceil(b.y0); y <= b.y1; y++) mark(x, y);
  for (const [a, b] of roads) {
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.5);
    for (let k = 0; k <= steps; k++) mark(a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps);
  }
  for (const p of points) mark(p[0], p[1]);
  const pass = (from: number, to: number, dir: 1 | -1) => {
    for (let j = from; j !== to; j += dir) {
      for (let i = from; i !== to; i += dir) {
        let best = d[j * size + i]!;
        for (const [di, dj, w] of [[-dir, 0, 1], [0, -dir, 1], [-dir, -dir, Math.SQRT2], [dir, -dir, Math.SQRT2]] as const) {
          const ni = i + di;
          const nj = j + dj;
          if (ni >= 0 && nj >= 0 && ni < size && nj < size) best = Math.min(best, d[nj * size + ni]! + w);
        }
        d[j * size + i] = best;
      }
    }
  };
  pass(0, size, 1);
  pass(size - 1, -1, -1);
  return (x: number, y: number) => d[Math.min(size - 1, Math.max(0, Math.round(y + R))) * size + Math.min(size - 1, Math.max(0, Math.round(x + R)))]!;
}

function forestDepth(R: number, village: Village, fields: readonly { x: number; y: number }[]) {
  const { roads, sites } = groundFeatures(village);
  const reach = reachGrid(R, keepClear(village), roads, [...sites, ...fields.map((f): Pt => [f.x, f.y])]);
  return (x: number, y: number) => {
    const t = Math.min(1, Math.max(0, (reach(x, y) - FOREST_NEAR) / (FOREST_FAR - FOREST_NEAR)));
    return t * t * (3 - 2 * t);
  };
}

/** So a small village sits in a clearing. */
export function forestPlan(R: number, village: Village, fields: readonly { x: number; y: number }[]): Tree[] {
  const clear = keepClear(village);
  const { roads, sites, woods } = groundFeatures(village);
  const worked = [...sitesOf(village).values()];
  const camps = [...campsOf(village).values()];
  const fellers = inUse(village).filter((p) => p.kind === "forest").flatMap((p) => Array.from({ length: p.spots }, (_, n) => spotOf(p, n)));
  const depth = forestDepth(R, village, fields);
  const trees: Tree[] = [];
  const step = FOREST_STEP;
  for (let gx = -R + 1; gx < R - 0.5; gx += step) {
    for (let gy = -R + 1; gy < R - 0.5; gy += step) {
      const n = (gx + R) * 131 + (gy + R) * 7;
      const x = gx + (noise(n) - 0.5) * step;
      const y = gy + (noise(n + 1) - 0.5) * step;
      const density = 0.02 + 0.88 * depth(x, y);
      if (noise(n + 2) > density) continue;
      if (clear.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1)) continue;
      if (roads.some(([p, q]) => distToSegment(x, y, p, q) < 2.2)) continue;
      if (sites.some((p) => Math.hypot(p[0] - x, p[1] - y) < 2.6)) continue;
      if (woods.trails.some(([p, q]) => distToSegment(x, y, p, q) < 1.2)) continue;
      if (fellers.some((f) => Math.hypot(f.x - x, f.y - y) < 1.1)) continue;
      if (worked.some((site) => Math.hypot(site.at.x - x, site.at.y - y) < site.reach + 1)) continue;
      if (camps.some(({ box }) => x > box.x0 - 1 && x < box.x1 + 1 && y > box.y0 - 1 && y < box.y1 + 1)) continue;
      if (fields.some((f) => Math.hypot(f.x - x, f.y - y) < 2.4)) continue;
      trees.push({ x, y, size: 0.8 + noise(n + 3) * 0.6, kind: Math.floor(noise(n + 4) * 4) });
    }
  }
  return trees.sort((p, q) => p.x + p.y - (q.x + q.y));
}

function paintForest(ctx: Ctx, R: number, village: Village, fields: readonly { x: number; y: number }[]) {
  for (const tr of forestPlan(R, village, fields)) tree(ctx, tr.x, tr.y, tr.size, tr.kind);
  const groves = inUse(village).filter((p) => p.kind === "grove" || p.kind === "forest");
  groves.sort((p, q) => p.at.x + p.at.y - (q.at.x + q.at.y));
  for (const grove of groves) for (const t of standOf(grove)) tree(ctx, t.x, t.y, t.size, t.kind);
  for (const site of sitesOf(village).values()) {
    if (site.kind === "lake") paintLake(ctx, site);
    else if (site.kind === "hunting") paintMeadow(ctx, site);
    else paintQuarry(ctx, site);
  }
}

const inUse = (village: Village) => sitesInUse(village.world, village.apprentices.flatMap((a) => (a.work ? [a.work.site] : [])));

function groveTrees(site: Pocket): Tree[] {
  const { x, y } = site.at;
  const seed = Math.round(x * 31 + y * 17);
  return Array.from({ length: 4 }, (_, i) => ({ x: x + (noise(seed + i) - 0.5) * 2.2, y: y + (noise(seed + i + 9) - 0.5) * 1.6, size: 0.75 + noise(seed + i + 3) * 0.3, kind: Math.floor(noise(seed + i + 5) * 4) }));
}

/** A dense stand on the far side of the forest site, so whoever fells it works at the treeline with the woods behind. */
function woodsTrees(site: Pocket): Tree[] {
  const { x, y } = site.at;
  const seed = Math.round(x * 31 + y * 17);
  const out = Math.atan2(y, x);
  const trees = Array.from({ length: 9 }, (_, i) => {
    const angle = out + (noise(seed + i) - 0.5) * 2.4;
    const r = 0.3 + noise(seed + i + 9) * 1.6;
    return { x: x + Math.cos(angle) * r, y: y + Math.sin(angle) * r, size: 0.85 + noise(seed + i + 3) * 0.35, kind: Math.floor(noise(seed + i + 5) * 4) };
  });
  return trees.sort((p, q) => p.x + p.y - (q.x + q.y));
}

const standOf = (site: Pocket) => (site.kind === "grove" ? groveTrees : woodsTrees)(site);

/** Also read by treesOf: the forest keeps off the fields. */
export function sceneryOf(village: Village): Scenery[] {
  const ground = groundFeatures(village);
  const sites: Pt[] = [...ground.sites, ...[...sitesOf(village).values()].map((site): Pt => [site.at.x, site.at.y]), ...[...campsOf(village).values()].map((camp): Pt => [camp.at.x, camp.at.y])];
  return sceneryPlan(islandRadius(village), keepClear(village), ground.roads, sites, village.workshops.length);
}

let planted: { village: Village; trees: Tree[] } | undefined;

export function treesOf(village: Village): Tree[] {
  if (planted?.village === village) return planted.trees;
  const fields = sceneryOf(village).filter((s) => s.kind === "field");
  const trees = [...forestPlan(islandRadius(village), village, fields), ...inUse(village).filter((p) => p.kind === "grove" || p.kind === "forest").flatMap(standOf)];
  planted = { village, trees };
  return trees;
}

const ring = (cx: number, cy: number, radius: (angle: number) => number, n: number): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const r = radius(a);
    return iso(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  });

const BANK_STONES = ["#8d877c", "#a49d90", "#77716a"];

/** The water's colours and the sand are baked; ripples and glints are drawn live over them. */
function paintLake(ctx: Ctx, lake: Lake) {
  const { x, y } = lake.at;
  const n = lake.big ? 72 : 36;
  const seed = Math.round(x * 31 + y * 17);
  const edge = (a: number) => shoreAt(lake, a);
  polygon(ctx, ring(x, y, (a) => edge(a) + lake.sand, n), "#bba77c");
  for (let i = 0; i < (lake.big ? 60 : 18); i++) {
    const a = noise(seed + i * 1.7) * Math.PI * 2;
    const p = iso(x + Math.cos(a) * (edge(a) + lake.sand * noise(seed + i * 2.9)), y + Math.sin(a) * (edge(a) + lake.sand * noise(seed + i * 2.9)));
    ellipse(ctx, p, 1.2 + noise(seed + i) * 1.6, 0.7 + noise(seed + i + 1), "rgba(150,130,90,.45)");
  }
  polygon(ctx, ring(x, y, (a) => edge(a) + Math.min(0.18, lake.sand * 0.5), n), "#8b7d5b");
  const [cx, cy] = iso(x, y);
  const R0 = lake.r * 32 * 1.15;
  const water = ctx.createRadialGradient(cx, cy, 2, cx, cy, R0);
  water.addColorStop(0, "#1d4f78");
  water.addColorStop(0.6, "#2f6e9c");
  water.addColorStop(0.86, "#4e95bf");
  water.addColorStop(1, "#86c3d6");
  ctx.save();
  polygon(ctx, ring(x, y, edge, n), "#86c3d6");
  ctx.beginPath();
  ring(x, y, edge, n).forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.closePath();
  ctx.clip();
  ctx.translate(cx, cy);
  ctx.scale(1, 0.5);
  ctx.translate(-cx, -cy);
  ctx.fillStyle = water;
  ctx.fillRect(cx - R0 * 1.2, cy - R0 * 1.2, R0 * 2.4, R0 * 2.4);
  ctx.restore();
  polygon(ctx, ring(x, y, (a) => edge(a) - Math.min(0.35, lake.r * 0.2), n), "rgba(0,0,0,0)", "rgba(160,215,230,.45)", 1.5);
  const pads = lake.big ? 7 : 2;
  for (let i = 0; i < pads; i++) {
    const a = 2.4 + noise(seed + i * 5.1) * 2.2;
    const d = edge(a) * (0.55 + noise(seed + i * 3.3) * 0.3);
    const p = iso(x + Math.cos(a) * d, y + Math.sin(a) * d);
    ellipse(ctx, p, lake.big ? 7 : 4.5, lake.big ? 3.2 : 2, "#4f8f3a");
    ellipse(ctx, [p[0] + 1.5, p[1] - 0.5], lake.big ? 2.4 : 1.6, lake.big ? 1.1 : 0.8, "#3f7a2f");
    if (noise(seed + i * 7.7) < 0.5) ellipse(ctx, [p[0] + 2, p[1] - 1], 1.5, 1.1, "#f6d1e0");
  }
  const reeds = lake.big ? 26 : 9;
  ctx.lineWidth = 1.3;
  for (let i = 0; i < reeds; i++) {
    const a = 3.2 + (i / reeds) * (lake.big ? 2.6 : 1.8) + (noise(seed + i) - 0.5) * 0.15;
    const p = iso(x + Math.cos(a) * (edge(a) + 0.06), y + Math.sin(a) * (edge(a) + 0.06));
    const h = 8 + (i % 4) * 2.2;
    ctx.strokeStyle = i % 3 ? "#5d8a3a" : "#6f9c45";
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(p[0] + (i % 3) - 1, p[1] - h);
    ctx.stroke();
    if (i % 3 === 0) {
      ctx.fillStyle = "#7a5a2e";
      ctx.fillRect(p[0] + (i % 3) - 2, p[1] - h - 3, 2, 4);
    }
  }
  const stones = lake.big ? 14 : 5;
  for (let i = 0; i < stones; i++) {
    const a = noise(seed + i * 4.3) * Math.PI * 2;
    const d = edge(a) + lake.sand * (0.3 + noise(seed + i * 6.1) * 0.5);
    const p = iso(x + Math.cos(a) * d, y + Math.sin(a) * d);
    const s = 2.2 + noise(seed + i) * 2.6;
    ellipse(ctx, [p[0] + 1, p[1] + 0.8], s * 1.1, s * 0.5, "rgba(20,30,10,.25)");
    ellipse(ctx, p, s, s * 0.62, BANK_STONES[i % 3]!);
    ellipse(ctx, [p[0] - s * 0.3, p[1] - s * 0.25], s * 0.45, s * 0.25, "rgba(255,255,255,.22)");
  }
}

function paintMeadow(ctx: Ctx, g: Ground) {
  const { x, y } = g.at;
  const seed = Math.round(x * 31 + y * 17);
  const n = g.big ? 40 : 28;
  const rim = (a: number) => g.r * (0.95 + 0.05 * Math.sin(4 * a + seed));
  polygon(ctx, ring(x, y, rim, n), "rgba(150,170,80,.55)");
  polygon(ctx, ring(x, y, (a) => rim(a) * 0.92, n), "rgba(0,0,0,0)", "rgba(170,140,90,.5)", 3);
  polygon(ctx, ring(x, y, (a) => rim(a) * 0.7, n), "rgba(170,190,95,.5)");
  ctx.lineWidth = 1;
  for (let i = 0; i < (g.big ? 120 : 50); i++) {
    const a = noise(seed + i * 1.3) * Math.PI * 2;
    const d = Math.sqrt(noise(seed + i * 2.1)) * g.r * 0.75;
    const [px, py] = iso(x + Math.cos(a) * d, y + Math.sin(a) * d);
    ctx.strokeStyle = i % 3 ? "rgba(95,125,45,.7)" : "rgba(185,175,95,.7)";
    ctx.beginPath();
    ctx.moveTo(px - 2, py);
    ctx.lineTo(px - 1, py - 4);
    ctx.moveTo(px, py);
    ctx.lineTo(px + 0.5, py - 5);
    ctx.moveTo(px + 2, py);
    ctx.lineTo(px + 2, py - 3.5);
    ctx.stroke();
    if (i % 7 === 0) ellipse(ctx, [px + 1, py - 5], 1.3, 1, FLOWERS[i % FLOWERS.length]!);
  }
}

function paintQuarry(ctx: Ctx, q: Quarry) {
  const { x, y } = q.at;
  const seed = Math.round(x * 31 + y * 17);
  const n = q.big ? 40 : 24;
  const rim = (a: number) => q.r * (0.96 + 0.04 * Math.sin(3 * a + seed));
  polygon(ctx, ring(x, y, rim, n), "#8f8676");
  polygon(ctx, ring(x, y, (a) => rim(a) - 0.12, n), "#a39a89");
  polygon(ctx, ring(x + 0.12 * q.r, y + 0.12 * q.r, (a) => rim(a) * 0.62, n), "#b0a796");
  for (let i = 0; i < (q.big ? 140 : 40); i++) {
    const a = noise(seed + i * 1.3) * Math.PI * 2;
    const d = Math.sqrt(noise(seed + i * 2.1)) * q.r * 0.92;
    const p = iso(x + Math.cos(a) * d, y + Math.sin(a) * d);
    ellipse(ctx, p, 0.8 + noise(seed + i) * 1.6, 0.5 + noise(seed + i + 3) * 0.8, i % 3 ? "rgba(110,100,85,.45)" : "rgba(225,218,200,.55)");
  }
  ctx.strokeStyle = "rgba(80,70,58,.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < (q.big ? 9 : 3); i++) {
    const a = noise(seed + i * 9.1) * Math.PI * 2;
    const d = noise(seed + i * 4.7) * q.r * 0.7;
    const from = iso(x + Math.cos(a) * d, y + Math.sin(a) * d);
    ctx.moveTo(from[0], from[1]);
    ctx.lineTo(from[0] + (noise(seed + i) - 0.5) * 18, from[1] + (noise(seed + i + 1) - 0.5) * 7);
    ctx.lineTo(from[0] + (noise(seed + i + 2) - 0.5) * 26, from[1] + (noise(seed + i + 3) - 0.5) * 10);
  }
  ctx.stroke();
  const [mx, my] = iso(q.mine.x + q.mine.w / 2, q.mine.y + q.mine.d + 0.35);
  ellipse(ctx, [mx, my], 14 * Math.max(0.6, q.mine.w), 5 * Math.max(0.6, q.mine.w), "rgba(60,50,40,.28)");
}
