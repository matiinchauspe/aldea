import { MARKET } from "../../model/pockets";
import { ellipse, fp } from "./buildings";
import { drawFigure } from "./figure";
import { stall } from "./goods";
import { iso } from "./iso";
import { lookOf } from "./look";
import { poseOf } from "./pose";
import type { Prop } from "./props";

type Ctx = CanvasRenderingContext2D;

export const FOUNTAIN_REACH = 0.85;
export const WELL_AT = { x: -4.1, y: -1.1 };
/** The only gap in the Square's surroundings clear of every lane, trail and plot is below its south edge, not at MARKET itself. */
export const STALL = { x: -2.5, y: 2.6, w: 1.6, d: 1.0 };
export const SELLER_AT = { x: STALL.x - 0.55, y: STALL.y + STALL.d * 0.8 };

function cylinder(ctx: Ctx, px: number, py: number, rx: number, ry: number, h: number, top: string, side: string) {
  ellipse(ctx, px, py, rx, ry, side);
  ctx.fillStyle = side;
  ctx.fillRect(px - rx, py - h, rx * 2, h);
  ellipse(ctx, px, py - h, rx, ry, top);
}

function drawFountain(ctx: Ctx, now: number) {
  const [px, py] = iso(0, 0);
  ellipse(ctx, px + 2, py + 2, 31, 15, "rgba(0,0,0,.22)");
  cylinder(ctx, px, py, 28, 14, 9, "#b3ab97", "#7d745f");
  ellipse(ctx, px, py - 9, 23.5, 11.5, "#5ea6d0");
  ellipse(ctx, px, py - 9, 23.5, 11.5, "rgba(255,255,255,.12)");
  const t = now / 1000;
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 2; i++) {
    const k = (t * 0.5 + i / 2) % 1;
    ctx.globalAlpha = 0.5 * (1 - k);
    ctx.strokeStyle = "#e6f4fb";
    ctx.beginPath();
    ctx.ellipse(px, py - 9, 5 + k * 17, 2.5 + k * 8.4, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  cylinder(ctx, px, py - 9, 5, 2.5, 20, "#c4bca8", "#8d8470");
  cylinder(ctx, px, py - 29, 12, 6, 4, "#b3ab97", "#7d745f");
  ellipse(ctx, px, py - 33, 9.5, 4.6, "#6fb4d8");
  ctx.strokeStyle = "rgba(220,240,250,.8)";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(px, py - 33);
  ctx.lineTo(px, py - 46 - Math.sin(t * 3) * 1.5);
  ctx.stroke();
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    const reach = 5 + (i >> 1) * 2.4;
    ctx.moveTo(px, py - 46);
    ctx.quadraticCurveTo(px + side * reach * 0.7, py - 50, px + side * reach, py - 33);
  }
  ctx.stroke();
}

function drawWell(ctx: Ctx) {
  const [px, py] = iso(WELL_AT.x, WELL_AT.y);
  ellipse(ctx, px + 2, py + 2, 22, 10, "rgba(0,0,0,.24)");
  cylinder(ctx, px, py, 17, 8.5, 13, "#a6a092", "#7b766a");
  ctx.strokeStyle = "rgba(0,0,0,.22)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = -12; i <= 12; i += 8) {
    ctx.moveTo(px + i, py - 12);
    ctx.lineTo(px + i, py - 1);
  }
  ctx.moveTo(px - 17, py - 6.5);
  ctx.lineTo(px + 17, py - 6.5);
  ctx.stroke();
  ellipse(ctx, px, py - 13, 12, 6, "#28323a");
  ctx.fillStyle = "#6b4a2a";
  for (const sx of [-15, 13]) ctx.fillRect(px + sx, py - 36, 3, 24);
  const apex: [number, number] = [px, py - 54];
  fp(ctx, [[px - 22, py - 34], [px, py - 25], apex], "#8f3727", "rgba(0,0,0,.3)");
  fp(ctx, [[px, py - 25], [px + 22, py - 34], apex], "#b34c36", "rgba(0,0,0,.3)");
  ctx.strokeStyle = "#e8dcc0";
  ctx.beginPath();
  ctx.moveTo(px + 1, py - 33);
  ctx.lineTo(px + 1, py - 19);
  ctx.stroke();
  ctx.fillStyle = "#5a3b24";
  ctx.fillRect(px - 2, py - 19, 4, 3);
}

function drawStall(ctx: Ctx, now: number) {
  stall(ctx, STALL.x, STALL.y, STALL.w, STALL.d, "#c0392b", true);
  const [sx, sy] = iso(SELLER_AT.x, SELLER_AT.y);
  const seconds = now / 1000;
  drawFigure(ctx, [sx, sy], { look: lookOf("market-seller"), color: "#c0392b", pose: poseOf({ kind: "stand" }, seconds, 0, 0.3), dir: "front", clock: seconds });
}

/** `foot` is the ground the prop covers, in tiles: the clearance test and the shadows read it. */
export function plazaProps(now: number): Prop[] {
  const f = FOUNTAIN_REACH;
  return [
    { depth: 0.3, draw: (ctx) => drawFountain(ctx, now), foot: { x0: -f, y0: -f, x1: f, y1: f }, cast: { kind: "blob", x: 0, y: 0, reach: 0.9, half: 22 } },
    { depth: WELL_AT.x + WELL_AT.y, draw: drawWell, foot: { x0: WELL_AT.x - 0.6, y0: WELL_AT.y - 0.6, x1: WELL_AT.x + 0.6, y1: WELL_AT.y + 0.6 }, cast: { kind: "blob", x: WELL_AT.x, y: WELL_AT.y, reach: 0.9, half: 14 } },
    {
      depth: STALL.x + STALL.y + STALL.d,
      draw: (ctx) => drawStall(ctx, now),
      foot: { x0: STALL.x - 0.9, y0: STALL.y - 0.1, x1: STALL.x + STALL.w + 0.1, y1: STALL.y + STALL.d + 0.1 },
      cast: { kind: "blob", x: STALL.x + STALL.w / 2, y: STALL.y + STALL.d / 2, reach: 0.9, half: 20 },
    },
  ];
}
