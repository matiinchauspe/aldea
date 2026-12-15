import { ellipse, fp, seg, solid } from "./buildings";
import { lerp } from "./colors";
import { iso } from "./iso";

type Ctx = CanvasRenderingContext2D;

function sack(ctx: Ctx, px: number, py: number, s: number) {
  ctx.beginPath();
  ctx.moveTo(px - 6 * s, py);
  ctx.quadraticCurveTo(px - 8 * s, py - 9 * s, px - 2.5 * s, py - 13 * s);
  ctx.lineTo(px + 2.5 * s, py - 13 * s);
  ctx.quadraticCurveTo(px + 8 * s, py - 9 * s, px + 6 * s, py);
  ctx.closePath();
  ctx.fillStyle = "#d8c9a4";
  ctx.fill();
  ctx.strokeStyle = "rgba(60,40,15,.35)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,.14)";
  ctx.fillRect(px + 1 * s, py - 12 * s, 4.5 * s, 11 * s);
  ctx.fillStyle = "#8a6a46";
  ctx.fillRect(px - 3 * s, py - 13.5 * s, 6 * s, 2 * s);
}

export function sacks(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px + 1, py + 1, 14, 5, "rgba(0,0,0,.22)");
  sack(ctx, px - 7, py, 1);
  sack(ctx, px + 7, py + 1, 1);
  sack(ctx, px, py - 9, 0.95);
}

export function haystack(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px + 2, py + 1, 22, 8, "rgba(0,0,0,.22)");
  ctx.beginPath();
  ctx.moveTo(px - 20, py);
  ctx.bezierCurveTo(px - 20, py - 22, px - 8, py - 32, px, py - 32);
  ctx.bezierCurveTo(px + 8, py - 32, px + 20, py - 22, px + 20, py);
  ctx.quadraticCurveTo(px, py + 8, px - 20, py);
  ctx.fillStyle = "#d9b857";
  ctx.fill();
  ctx.strokeStyle = "rgba(120,85,20,.5)";
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  for (let i = -2; i <= 2; i++) {
    ctx.moveTo(px + i * 6, py - 4);
    ctx.quadraticCurveTo(px + i * 5, py - 16, px + i * 2.5, py - 28);
  }
  ctx.strokeStyle = "rgba(150,110,30,.55)";
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(px + 6, py - 2);
  ctx.bezierCurveTo(px + 20, py - 6, px + 18, py - 22, px + 4, py - 31);
  ctx.bezierCurveTo(px + 14, py - 20, px + 14, py - 8, px + 6, py - 2);
  ctx.fillStyle = "rgba(90,60,10,.16)";
  ctx.fill();
}

export function bale(ctx: Ctx, x: number, y: number, lift = 0) {
  solid(ctx, x - 0.3, y - 0.2, lift, 0.6, 0.4, 9, "#d6b65a");
  ctx.beginPath();
  ctx.strokeStyle = "rgba(90,60,10,.55)";
  ctx.lineWidth = 1;
  for (const t of [0.3, 0.7]) seg(ctx, iso(x - 0.3 + 0.6 * t, y + 0.2, lift), iso(x - 0.3 + 0.6 * t, y + 0.2, lift + 9));
  ctx.stroke();
}

export function trough(ctx: Ctx, x: number, y: number) {
  solid(ctx, x - 0.55, y - 0.2, 0, 1.1, 0.4, 6, "#7a5a3a");
  fp(ctx, [iso(x - 0.5, y - 0.15, 6), iso(x + 0.5, y - 0.15, 6), iso(x + 0.5, y + 0.15, 6), iso(x - 0.5, y + 0.15, 6)], "#5f9fc4");
}

export function stonePile(ctx: Ctx, x: number, y: number) {
  solid(ctx, x - 0.5, y - 0.3, 0, 0.5, 0.45, 8, "#8f8a80");
  solid(ctx, x + 0.05, y - 0.2, 0, 0.45, 0.4, 6, "#a39e94");
  solid(ctx, x - 0.3, y + 0.15, 0, 0.5, 0.4, 7, "#9b968b");
  solid(ctx, x - 0.4, y - 0.2, 8, 0.4, 0.3, 5, "#b2ada2");
}

export function millstone(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px + 1, py + 1, 13, 5, "rgba(0,0,0,.22)");
  ellipse(ctx, px, py - 4, 12, 5.2, "#7d796f");
  ctx.fillStyle = "#7d796f";
  ctx.fillRect(px - 12, py - 4, 24, 4);
  ellipse(ctx, px, py, 12, 5.2, "#7d796f");
  ellipse(ctx, px, py - 4, 12, 5.2, "#b4afa3");
  ellipse(ctx, px, py - 4, 3.2, 1.5, "#5d5a52");
}

const FRUIT = ["#d6453a", "#8fbf4a", "#e8a23a", "#d6453a", "#8fbf4a"];

/** A canvas-roofed stall: its footprint is x..x+w, y..y+d, the counter on the front edge. */
export function stall(ctx: Ctx, x: number, y: number, w: number, d: number, stripe: string, goods: boolean) {
  const [cx, cy] = iso(x + w / 2, y + d / 2);
  ellipse(ctx, cx, cy, w * 24, d * 12, "rgba(0,0,0,.2)");
  const post = (px: number, py: number) => solid(ctx, px - 0.05, py - 0.05, 0, 0.1, 0.1, 40, "#7a5232");
  post(x + 0.06, y + 0.06);
  post(x + w - 0.06, y + 0.06);
  solid(ctx, x + 0.08, y + d - 0.5, 0, w - 0.16, 0.38, 13, "#a07a4b");
  if (goods) {
    for (let i = 0; i < 5; i++) {
      const [gx, gy] = iso(x + 0.25 + (i * (w - 0.5)) / 4, y + d - 0.3, 13);
      ellipse(ctx, gx, gy - 1.5, 2.6, 2.3, FRUIT[i]!);
    }
    solid(ctx, x + w - 0.55, y + 0.2, 0, 0.4, 0.4, 9, "#b08550");
    solid(ctx, x + 0.12, y + 0.2, 0, 0.4, 0.4, 7, "#6fa86a");
  }
  post(x + 0.06, y + d - 0.06);
  post(x + w - 0.06, y + d - 0.06);
  const n = 6;
  for (let i = 0; i < n; i++) {
    const a = lerp(x - 0.12, x + w + 0.12, i / n);
    const b = lerp(x - 0.12, x + w + 0.12, (i + 1) / n);
    fp(ctx, [iso(a, y - 0.05, 48), iso(b, y - 0.05, 48), iso(b, y + d + 0.15, 36), iso(a, y + d + 0.15, 36)], i % 2 ? "#f3ead9" : stripe, "rgba(0,0,0,.18)");
  }
  fp(ctx, [iso(x - 0.12, y + d + 0.15, 36), iso(x + w + 0.12, y + d + 0.15, 36), iso(x + w + 0.12, y + d + 0.15, 32), iso(x - 0.12, y + d + 0.15, 32)], "#9a2f24");
}

export function flowerbed(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px, py, 17, 7, "#6b4a2c");
  ellipse(ctx, px, py - 1, 15, 6, "#4a8a3c");
  const palette = ["#e8506a", "#f2c14e", "#f4efe6", "#b06ad8"];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const fx = px + Math.cos(a) * (3 + (i % 3) * 4);
    const fy = py - 2 + Math.sin(a) * (1.5 + (i % 3) * 1.6);
    ctx.strokeStyle = "#2f6127";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - 4);
    ctx.stroke();
    ellipse(ctx, fx, fy - 5, 1.9, 1.9, palette[i % palette.length]!);
  }
}

export function chopBlock(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px + 1, py, 7, 3, "rgba(0,0,0,.25)");
  ctx.fillStyle = "#6b4426";
  ctx.fillRect(px - 5, py - 9, 10, 9);
  ellipse(ctx, px, py - 9, 5, 2.5, "#d9b27a");
  ctx.strokeStyle = "#5a3b24";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px + 1, py - 10);
  ctx.lineTo(px + 9, py - 22);
  ctx.stroke();
  ctx.fillStyle = "#8d949b";
  ctx.beginPath();
  ctx.moveTo(px + 7, py - 21);
  ctx.lineTo(px + 14, py - 19);
  ctx.lineTo(px + 10, py - 14);
  ctx.closePath();
  ctx.fill();
}

export function bench(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px, py + 1, 15, 4.5, "rgba(0,0,0,.22)");
  solid(ctx, x - 0.55, y - 0.12, 7, 1.1, 0.24, 3, "#9a6e42");
  solid(ctx, x - 0.5, y - 0.1, 0, 0.1, 0.2, 7, "#6b4a2c");
  solid(ctx, x + 0.4, y - 0.1, 0, 0.1, 0.2, 7, "#6b4a2c");
}

export function sapling(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px + 2, py, 10, 4, "rgba(10,25,5,.28)");
  ctx.fillStyle = "#6b4426";
  ctx.fillRect(px - 1.8, py - 16, 3.6, 16);
  ellipse(ctx, px - 5, py - 20, 8, 7, "#2f6127");
  ellipse(ctx, px + 5, py - 22, 8, 7, "#3b7631");
  ellipse(ctx, px, py - 27, 8.5, 7.5, "#4a8a3c");
}

export function washLine(ctx: Ctx, x: number, y: number) {
  const a = iso(x - 0.6, y, 0);
  const b = iso(x + 0.6, y, 0);
  ctx.strokeStyle = "#6b4a2c";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (const p of [a, b]) {
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(p[0], p[1] - 24);
  }
  ctx.stroke();
  ctx.strokeStyle = "rgba(60,40,15,.6)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1] - 22);
  ctx.quadraticCurveTo((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 17, b[0], b[1] - 22);
  ctx.stroke();
  const cloth = ["#e8506a", "#f4efe6", "#5ea6d0"];
  for (let i = 0; i < 3; i++) {
    const t = 0.22 + i * 0.28;
    const cx = a[0] + (b[0] - a[0]) * t;
    const cy = a[1] + (b[1] - a[1]) * t - 21 + Math.sin(t * Math.PI) * 4.5;
    ctx.fillStyle = cloth[i]!;
    ctx.fillRect(cx - 3, cy, 6, 9 - i);
  }
}

export function ladderRack(ctx: Ctx, x: number, y: number) {
  const [px, py] = iso(x, y);
  ellipse(ctx, px, py + 1, 11, 3.5, "rgba(0,0,0,.2)");
  ctx.strokeStyle = "#8a6a46";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  for (const dx of [-5, 5]) {
    ctx.moveTo(px + dx, py);
    ctx.lineTo(px + dx + 4, py - 26);
  }
  for (let i = 1; i < 5; i++) {
    ctx.moveTo(px - 5 + i * 0.7, py - i * 5.2);
    ctx.lineTo(px + 5 + i * 0.7, py - i * 5.2);
  }
  ctx.stroke();
}
