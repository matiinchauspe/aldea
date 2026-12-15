import { overflowFor, pocketsFor, type Pocket } from "../../model/pockets";
import type { Village } from "../../model/village";
import { noise } from "./colors";
import type { GroundFrame } from "./ground";
import { iso, type Pt } from "./iso";
import { FORGE_BODY, footprintOf, keepClear, type Footprint } from "./layout";
import { roadsOf } from "./roads";

const SOIL_DEPTH = 34;
/** How deep the forest runs in from the island's edge, in tiles. */
const FOREST_BAND = 9;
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
  for (let i = 0; i < 1400 * area; i++) {
    const x = (noise(i + 11000) * 2 - 1) * R;
    const y = (noise(i * 1.37 + 11500) * 2 - 1) * R;
    if (R - Math.max(Math.abs(x), Math.abs(y)) < FOREST_BAND) ellipse(ctx, iso(x, y), 20, 10, "rgba(28,52,18,.22)");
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
  paintForest(ctx, R, village);
}

const plot = (f: Pick<Footprint, "x" | "y" | "w" | "d">, pad: number): Pt[] => [
  iso(f.x - pad, f.y - pad),
  iso(f.x + f.w + pad, f.y - pad),
  iso(f.x + f.w + pad, f.y + f.d + pad),
  iso(f.x - pad, f.y + f.d + pad),
];

/** What sits a building on the ground rather than floating over it: soft contact shade, worn yard, a plinth, flower boxes. */
function paintGrounding(ctx: Ctx, village: Village, scale: number) {
  const homes = village.workshops.filter((w) => !w.inForge);
  const bodies: Footprint[] = homes.map(footprintOf);
  if (village.workshops.some((w) => w.inForge)) bodies.push(FORGE_BODY);
  ctx.save();
  // The filter blurs in canvas pixels, so it follows the bake's scale to stay the prototype's 6 world pixels.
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

function paintForest(ctx: Ctx, R: number, village: Village) {
  const clear = keepClear(village);
  const net = roadsOf(village);
  const roads: [Pt, Pt][] = [];
  for (const line of [net.avenue, ...net.lanes]) for (let i = 1; i < line.length; i++) roads.push([[line[i - 1]!.x, line[i - 1]!.y], [line[i]!.x, line[i]!.y]]);
  for (const [a, b] of [...net.footpaths, ...net.trails]) roads.push([[a.x, a.y], [b.x, b.y]]);
  const pockets = pocketsFor(village.rings);
  const trees: { x: number; y: number; size: number; kind: number }[] = [];
  const step = 1.7;
  for (let gx = -R + 1; gx < R - 0.5; gx += step) {
    for (let gy = -R + 1; gy < R - 0.5; gy += step) {
      const n = (gx + R) * 131 + (gy + R) * 7;
      const x = gx + (noise(n) - 0.5) * step;
      const y = gy + (noise(n + 1) - 0.5) * step;
      const edge = R - Math.max(Math.abs(x), Math.abs(y));
      const density = edge < FOREST_BAND ? 0.85 : 0.03;
      if (noise(n + 2) > density) continue;
      if (clear.some((b) => x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1)) continue;
      if (roads.some(([p, q]) => distToSegment(x, y, p, q) < 2.2)) continue;
      if (pockets.some((p) => Math.hypot(p.at.x - x, p.at.y - y) < 2.6)) continue;
      trees.push({ x, y, size: 0.8 + noise(n + 3) * 0.6, kind: Math.floor(noise(n + 4) * 4) });
    }
  }
  trees.sort((p, q) => p.x + p.y - (q.x + q.y));
  for (const tr of trees) tree(ctx, tr.x, tr.y, tr.size, tr.kind);
  const sites = [...pockets, overflowFor("grove", village.rings), overflowFor("outcrop", village.rings), overflowFor("pond", village.rings)];
  sites.sort((p, q) => p.at.x + p.at.y - (q.at.x + q.at.y));
  for (const site of sites) paintPocket(ctx, site);
}

const ROCK = ["#9a948a", "#b3ada1", "#7f7a70"];

function rock(ctx: Ctx, x: number, y: number, size: number, seed: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, [px + 2, py + 1], 11 * size, 4.5 * size, "rgba(20,30,10,.25)");
  polygon(ctx, [[px - 11 * size, py], [px - 7 * size, py - 11 * size], [px + 3 * size, py - 15 * size], [px + 11 * size, py - 5 * size], [px + 10 * size, py]], ROCK[seed % 3]!, "rgba(0,0,0,.25)");
  polygon(ctx, [[px - 7 * size, py - 11 * size], [px + 3 * size, py - 15 * size], [px + 11 * size, py - 5 * size], [px + 1 * size, py - 6 * size]], "rgba(255,255,255,.18)");
}

function paintPocket(ctx: Ctx, site: Pocket) {
  const { x, y } = site.at;
  const big = site.id.startsWith("edge.") ? 1.5 : 1;
  const seed = Math.round(x * 31 + y * 17);
  if (site.kind === "grove") {
    for (let i = 0; i < 4; i++) tree(ctx, x + (noise(seed + i) - 0.5) * 2.2 * big, y + (noise(seed + i + 9) - 0.5) * 1.6 * big, 0.75 + noise(seed + i + 3) * 0.3, Math.floor(noise(seed + i + 5) * 4));
  } else if (site.kind === "outcrop") {
    for (let i = 0; i < 3; i++) rock(ctx, x + (noise(seed + i) - 0.5) * 1.8 * big, y + (noise(seed + i + 9) - 0.5) * 1.4 * big, (0.55 + noise(seed + i + 3) * 0.4) * big, seed + i);
  } else {
    const [px, py] = iso(x, y);
    ellipse(ctx, [px, py], 36 * big, 18 * big, "#8d8470");
    ellipse(ctx, [px, py - 1], 31 * big, 15 * big, "#5aa3cf");
    ellipse(ctx, [px - 7 * big, py - 3], 14 * big, 5 * big, "rgba(255,255,255,.22)");
  }
}


