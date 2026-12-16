import { ellipse, seg, solid } from "./buildings";
import { noise } from "./colors";
import { iso, type Pt } from "./iso";
import type { Prop } from "./props";
import { shoreAt, type Block, type Game, type Quarry, type Site } from "./sites";

type Ctx = CanvasRenderingContext2D;

const CHUNK = ["#8c8880", "#99948a", "#85817a"];
const GOLD_CHUNK = ["#c9a227", "#d9b43a", "#b8921f"];
const foot = (b: Block) => ({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.d });
const depthOf = (b: Block) => b.x + b.w / 2 + b.y + b.d / 2;
const blob = (b: Block) => ({ kind: "blob" as const, x: b.x + b.w / 2, y: b.y + b.d / 2, reach: b.h / 40, half: Math.max(b.w, b.d) * 18 });

function drawChunk(ctx: Ctx, b: Block, i: number, gold: boolean) {
  solid(ctx, b.x, b.y, 0, b.w, b.d, b.h, (gold ? GOLD_CHUNK : CHUNK)[i % 3]!);
  ctx.strokeStyle = "rgba(60,50,40,.3)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let v = 8; v < b.h; v += 9) seg(ctx, iso(b.x, b.y + b.d, v), iso(b.x + b.w, b.y + b.d, v + (((i + v) % 3) - 1)));
  for (let v = 10; v < b.h; v += 11) seg(ctx, iso(b.x + b.w, b.y, v), iso(b.x + b.w, b.y + b.d, v + ((i + v) % 2)));
  ctx.stroke();
  const top = iso(b.x + b.w / 2, b.y + b.d / 2, b.h);
  ellipse(ctx, top[0], top[1], 9 * b.w, 3 * b.w, "rgba(90,130,60,.6)");
}

function drawBoulder(ctx: Ctx, b: Block) {
  solid(ctx, b.x, b.y, 0, b.w, b.d, b.h, "#8f8a80");
  solid(ctx, b.x + b.w * 0.25, b.y + b.d * 0.3, b.h, b.w * 0.5, b.d * 0.5, 5, "#a39e94");
}

function drawMine(ctx: Ctx, m: Block) {
  solid(ctx, m.x, m.y, 0, m.w, m.d, m.h, "#7f7a70");
  solid(ctx, m.x + m.w * 0.12, m.y + m.d * 0.1, m.h, m.w * 0.7, m.d * 0.7, m.h * 0.25, "#8c8679");
  const top = iso(m.x + m.w * 0.47, m.y + m.d * 0.45, m.h * 1.25);
  ellipse(ctx, top[0], top[1], 12 * m.w, 4.5 * m.w, "rgba(80,125,55,.7)");
  const y = m.y + m.d;
  const u0 = m.x + m.w * 0.3;
  const u1 = m.x + m.w * 0.7;
  const tall = Math.min(m.h * 0.62, 30);
  const face = (u: number, v: number) => iso(u, y, v);
  ctx.beginPath();
  [face(u0, 0), face(u1, 0), face(u1, tall * 0.85), face((u0 + u1) / 2, tall), face(u0, tall * 0.85)].forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  ctx.closePath();
  ctx.fillStyle = "#1e1712";
  ctx.fill();
  const post = 0.07;
  solid(ctx, u0 - post, y, 0, post, 0.06, tall, "#6b4a2b");
  solid(ctx, u1, y, 0, post, 0.06, tall, "#6b4a2b");
  solid(ctx, u0 - post * 2, y, tall, u1 - u0 + post * 4, 0.08, 4, "#5a3b24");
  ctx.strokeStyle = "#4a3a2c";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const u of [u0 + (u1 - u0) * 0.3, u0 + (u1 - u0) * 0.7]) seg(ctx, iso(u, y), iso(u, y + 0.45));
  for (let k = 0.08; k < 0.45; k += 0.12) seg(ctx, iso(u0 + (u1 - u0) * 0.22, y + k), iso(u0 + (u1 - u0) * 0.78, y + k));
  ctx.stroke();
  const cw = (u1 - u0) * 0.6;
  const cx = (u0 + u1) / 2 - cw / 2;
  solid(ctx, cx, y + 0.2, 1, cw, 0.22, 6, "#5a3b24");
  for (let i = 0; i < 3; i++) {
    const p = iso(cx + cw * (0.25 + i * 0.25), y + 0.31, 8);
    ellipse(ctx, p[0], p[1], 2.2, 1.4, i % 2 ? "#a39e94" : "#77716a");
  }
}

function drawGame(ctx: Ctx, g: Game, i: number, t: number) {
  const [px, py] = iso(g.at.x, g.at.y);
  const clock = t * 0.5 + i * 2.7;
  const turn = Math.sin(clock * 0.37) * 0.5;
  const sx = g.face.x * Math.cos(turn) - g.face.y * Math.sin(turn);
  const sy = g.face.x * Math.sin(turn) + g.face.y * Math.cos(turn);
  const side = sx - sy >= 0 ? 1 : -1;
  const grazing = Math.sin(clock) > -0.2;
  const step = Math.sin(clock * 3) * (grazing ? 0 : 0.6);
  ellipse(ctx, px, py, 7, 2.5, "rgba(0,0,0,.22)");
  ctx.strokeStyle = "#5a3e26";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  for (const dx of [-3.5, -2, 2.5, 4]) seg(ctx, [px + dx * side, py - 6], [px + dx * side + (dx > 0 ? step : -step), py]);
  ctx.stroke();
  ellipse(ctx, px, py - 7.5, 5.5, 2.8, "#9a6a3e");
  ellipse(ctx, px - 4.8 * side, py - 8, 1.4, 1.2, "#f1e6d2");
  const head: Pt = grazing ? [px + 6 * side, py - 3 + Math.sin(clock * 5) * 0.4] : [px + 6 * side, py - 14];
  ctx.strokeStyle = "#8a5d35";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  seg(ctx, [px + 3.5 * side, py - 8.5], head);
  ctx.stroke();
  ellipse(ctx, head[0] + 1 * side, head[1], 2.2, 1.5, "#8a5d35");
  ctx.strokeStyle = "#e7d7b8";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  seg(ctx, [head[0] - 0.5 * side, head[1] - 1], [head[0] - 1.5 * side, head[1] - 4]);
  seg(ctx, [head[0] + 0.5 * side, head[1] - 1], [head[0] + 1 * side, head[1] - 4]);
  ctx.stroke();
}

/** `t` in seconds, for the game's idle motion. */
export function siteProps(sites: Iterable<Site>, seen: (p: Pt) => boolean, t = 0): Prop[] {
  const props: Prop[] = [];
  for (const site of sites) {
    if (!seen(iso(site.at.x, site.at.y))) continue;
    if (site.kind === "hunting") {
      site.game.forEach((g, i) => props.push({ depth: g.at.x + g.at.y, draw: (ctx) => drawGame(ctx, g, i, t) }));
      continue;
    }
    if (site.kind !== "quarry") continue;
    props.push({ depth: depthOf(site.mine), draw: (ctx) => drawMine(ctx, site.mine), cast: blob(site.mine), foot: foot(site.mine) });
    site.chunks.forEach((b, i) => props.push({ depth: depthOf(b), draw: (ctx) => drawChunk(ctx, b, i, site.pocket.kind === "gold"), cast: blob(b), foot: foot(b) }));
    for (const b of site.boulders) props.push({ depth: depthOf(b), draw: (ctx) => drawBoulder(ctx, b), foot: foot(b) });
  }
  return props;
}

export const mineMouth = (q: Quarry): Pt => iso(q.mine.x + q.mine.w / 2, q.mine.y + q.mine.d + 0.1, 8);

/** Ripples, glints and the lapping edge move every frame, so they are drawn live over the baked water. */
export function drawLakeLife(ctx: Ctx, sites: Iterable<Site>, t: number, night: number, seen: (p: Pt) => boolean) {
  for (const lake of sites) {
    if (lake.kind !== "lake") continue;
    const [cx, cy] = iso(lake.at.x, lake.at.y);
    if (!seen([cx, cy])) continue;
    const n = lake.big ? 60 : 28;
    const edge: Pt[] = Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const r = shoreAt(lake, a) - 0.05;
      return iso(lake.at.x + Math.cos(a) * r, lake.at.y + Math.sin(a) * r);
    });
    const R0 = lake.r * 32 * 0.72 * 2;
    ctx.save();
    ctx.beginPath();
    edge.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.clip();
    const sky = ctx.createLinearGradient(cx - R0, cy - R0 * 0.5, cx + R0 * 0.3, cy + R0 * 0.4);
    sky.addColorStop(0, `rgba(215,235,250,${0.26 * (1 - night) + 0.06})`);
    sky.addColorStop(1, "rgba(215,235,250,0)");
    ctx.fillStyle = sky;
    ctx.fillRect(cx - R0, cy - R0, R0 * 2, R0 * 2);
    ctx.strokeStyle = "rgba(255,255,255,.3)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (let i = 0; i < (lake.big ? 9 : 3); i++) {
      const ox = Math.sin(t * 0.35 + i * 1.7 + lake.at.x) * R0 * 0.75;
      const oy = Math.cos(t * 0.27 + i * 2.3 + lake.at.y) * R0 * 0.35;
      const w = lake.big ? 10 : 6;
      ctx.moveTo(cx + ox - w, cy + oy);
      ctx.quadraticCurveTo(cx + ox, cy + oy - 2, cx + ox + w, cy + oy);
    }
    ctx.stroke();
    const [alpha, rgb] = night > 0.5 ? [0.45 * night, "235,240,255"] : [0.75 * (1 - night), "255,250,225"];
    for (let i = 0; i < (lake.big ? 8 : 3); i++) {
      ctx.fillStyle = `rgba(${rgb},${alpha * (0.4 + 0.6 * Math.abs(Math.sin(t * 2.6 + i * 2.1)))})`;
      ctx.beginPath();
      ctx.ellipse(cx + (noise(i + lake.at.x) - 0.5) * R0 * 0.7, cy - R0 * 0.12 + (noise(i * 2 + lake.at.y) - 0.5) * R0 * 0.3, lake.big ? 5 : 3, lake.big ? 1.1 : 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.lineDashOffset = -t * 6;
    ctx.strokeStyle = "rgba(250,252,255,.55)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    edge.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }
}

