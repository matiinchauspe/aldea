import { overflowFor, pocketsFor, type Pocket } from "../../model/pockets";
import type { Village } from "../../model/village";
import { noise } from "./colors";
import type { GroundFrame } from "./ground";
import { iso, type Pt } from "./iso";
import { entrance, keepClear } from "./layout";
import { roadsOf } from "./roads";
import { shoreAt, sitesOf, type Lake, type Quarry } from "./sites";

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

/**
 * The grass, the soil edge and the forest, painted once into the shared canvas. Roads, the Square
 * and buildings are drawn live over it, so zooming in never shows a soft, upscaled road.
 */
export function paintGround(ctx: Ctx, frame: GroundFrame, radius: number, village: Village): void {
  const R = radius;
  ctx.setTransform(frame.scale, 0, 0, frame.scale, -frame.x * frame.scale, -frame.y * frame.scale);
  const top: Pt[] = [iso(-R, -R), iso(R, -R), iso(R, R), iso(-R, R)];
  const [t, c, b, a] = top as [Pt, Pt, Pt, Pt];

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
  for (let i = 0; i < 700 * area; i++) ellipse(ctx, at(i + 2000), 5 + noise(i) * 8, 2.5 + noise(i + 7) * 4, "rgba(45,85,30,.16)");
  const tufts = Math.min(14000, 6500 * area);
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

  paintForest(ctx, R, village);
}

function paintForest(ctx: Ctx, R: number, village: Village) {
  const clear = keepClear(village);
  const net = roadsOf(village);
  const roads: [Pt, Pt][] = [];
  for (const line of [net.avenue, ...net.lanes]) for (let i = 1; i < line.length; i++) roads.push([[line[i - 1]!.x, line[i - 1]!.y], [line[i]!.x, line[i]!.y]]);
  for (const [a, b] of [...net.footpaths, ...net.trails]) roads.push([[a.x, a.y], [b.x, b.y]]);
  const pockets = pocketsFor(village.rings);
  const worked = [...sitesOf(village).values()];
  const trees: { x: number; y: number; size: number; kind: number }[] = [];
  const step = 1.7;
  for (let gx = -R + 1; gx < R - 0.5; gx += step) {
    for (let gy = -R + 1; gy < R - 0.5; gy += step) {
      const n = (gx + R) * 131 + (gy + R) * 7;
      const x = gx + (noise(n) - 0.5) * step;
      const y = gy + (noise(n + 1) - 0.5) * step;
      const edge = R - Math.max(Math.abs(x), Math.abs(y));
      const density = edge < 9 ? 0.85 : 0.03;
      if (noise(n + 2) > density) continue;
      if (clear.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1)) continue;
      if (roads.some(([p, q]) => distToSegment(x, y, p, q) < 2.2)) continue;
      if (pockets.some((p) => p.kind === "grove" && Math.hypot(p.at.x - x, p.at.y - y) < 2.6)) continue;
      if (worked.some((site) => Math.hypot(site.at.x - x, site.at.y - y) < site.reach + 1)) continue;
      trees.push({ x, y, size: 0.8 + noise(n + 3) * 0.6, kind: Math.floor(noise(n + 4) * 4) });
    }
  }
  trees.sort((p, q) => p.x + p.y - (q.x + q.y));
  for (const tr of trees) tree(ctx, tr.x, tr.y, tr.size, tr.kind);
  const groves = [...pockets, overflowFor("grove", village.rings)].filter((p) => p.kind === "grove");
  groves.sort((p, q) => p.at.x + p.at.y - (q.at.x + q.at.y));
  for (const grove of groves) paintGrove(ctx, grove);
  for (const site of worked) {
    if (site.kind === "lake") paintLake(ctx, site);
    else paintQuarry(ctx, site);
  }
}

function paintGrove(ctx: Ctx, site: Pocket) {
  const { x, y } = site.at;
  const big = site.id.startsWith("edge.") ? 1.5 : 1;
  const seed = Math.round(x * 31 + y * 17);
  for (let i = 0; i < 4; i++) tree(ctx, x + (noise(seed + i) - 0.5) * 2.2 * big, y + (noise(seed + i + 9) - 0.5) * 1.6 * big, 0.75 + noise(seed + i + 3) * 0.3, Math.floor(noise(seed + i + 5) * 4));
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

/** A worn floor: pale where feet and carts go, with grit, chips and the cracks of cut stone. */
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
