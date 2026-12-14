import type { Village } from "../../model/village";
import { noise } from "./colors";
import type { GroundFrame } from "./ground";
import { iso, type Pt } from "./iso";
import { entrance, footprintOf, keepClear } from "./layout";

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

export function roadTo(village: Village, index: number): [Pt, Pt] {
  const w = village.workshops[index]!;
  return [[0, 0], [w.plot.x, w.plot.y + footprintOf(w).d / 2 + 0.4]];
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
  const tones = ["rgba(95,140,60,.10)", "rgba(135,175,85,.09)", "rgba(65,105,42,.11)", "rgba(160,170,90,.07)"];
  for (let i = 0; i < 160 * area; i++) {
    const r = 30 + noise(i + 500) * 140;
    ellipse(ctx, at(i + 1000), r, r * 0.5, tones[i % 4]!);
  }
  for (let i = 0; i < 700 * area; i++) ellipse(ctx, at(i + 2000), 5 + noise(i) * 8, 2.5 + noise(i + 7) * 4, "rgba(45,85,30,.16)");
  const tufts = Math.min(6000, 2600 * area);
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
  const roads: [Pt, Pt][] = village.workshops.map((_, i) => roadTo(village, i));
  const gate = entrance(village);
  roads.push([[0, 0], [gate.x, gate.y]]);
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
      trees.push({ x, y, size: 0.8 + noise(n + 3) * 0.6, kind: Math.floor(noise(n + 4) * 4) });
    }
  }
  trees.sort((p, q) => p.x + p.y - (q.x + q.y));
  for (const tr of trees) tree(ctx, tr.x, tr.y, tr.size, tr.kind);
}


