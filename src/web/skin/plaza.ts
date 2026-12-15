import { MARKET } from "../../model/pockets";
import { ellipse, fp } from "./buildings";
import { drawFigure } from "./figure";
import { stall } from "./goods";
import { iso } from "./iso";
import { lookOf } from "./look";
import { poseOf } from "./pose";
import type { Prop } from "./props";

type Ctx = CanvasRenderingContext2D;

export const FOUNTAIN_REACH = 1.1;
export const WELL_AT = { x: -4.1, y: -1.1 };
/** The one spot near the Square clear of lanes, trails and plots, so it sits off the MARKET label. */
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
  const t = now / 1000;
  ellipse(ctx, px, py + 3, 50, 25, "rgba(0,0,0,.18)");
  ellipse(ctx, px, py, 48, 24, "#8f8576");
  ellipse(ctx, px, py - 5, 48, 24, "#b3a895");
  ellipse(ctx, px, py - 5, 41, 20, "#80766a");
  const water = ctx.createRadialGradient(px - 8, py - 8, 4, px, py - 5, 40);
  water.addColorStop(0, "#8cc8f0");
  water.addColorStop(1, "#3d84c4");
  ctx.fillStyle = water;
  ctx.beginPath();
  ctx.ellipse(px, py - 6, 39, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 1.3;
  for (let i = 0; i < 3; i++) {
    const k = (t * 0.5 + i / 3) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${0.55 * (1 - k)})`;
    ctx.beginPath();
    ctx.ellipse(px, py - 6, 6 + k * 32, 3 + k * 15, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#a89e8e";
  ctx.fillRect(px - 4, py - 34, 8, 28);
  ctx.fillStyle = "rgba(0,0,0,.15)";
  ctx.fillRect(px, py - 34, 4, 28);
  ellipse(ctx, px, py - 34, 14, 6, "#b8ad9a");
  ellipse(ctx, px, py - 35, 11, 4.5, "#6fb0e0");
  ctx.fillStyle = "#c9e6ff";
  ctx.beginPath();
  ctx.arc(px, py - 41 + Math.sin(t * 7), 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(220,240,250,.75)";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1;
    const reach = 7 + (i >> 1) * 4;
    ctx.moveTo(px, py - 42);
    ctx.quadraticCurveTo(px + side * reach * 0.7, py - 50, px + side * reach, py - 36);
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
    { depth: 0.3, draw: (ctx) => drawFountain(ctx, now), foot: { x0: -f, y0: -f, x1: f, y1: f }, cast: { kind: "blob", x: 0, y: 0, reach: 1.1, half: 40 } },
    { depth: WELL_AT.x + WELL_AT.y, draw: drawWell, foot: { x0: WELL_AT.x - 0.6, y0: WELL_AT.y - 0.6, x1: WELL_AT.x + 0.6, y1: WELL_AT.y + 0.6 }, cast: { kind: "blob", x: WELL_AT.x, y: WELL_AT.y, reach: 0.9, half: 14 } },
    {
      depth: STALL.x + STALL.y + STALL.d,
      draw: (ctx) => drawStall(ctx, now),
      foot: { x0: STALL.x - 0.9, y0: STALL.y - 0.1, x1: STALL.x + STALL.w + 0.1, y1: STALL.y + STALL.d + 0.1 },
      cast: { kind: "blob", x: STALL.x + STALL.w / 2, y: STALL.y + STALL.d / 2, reach: 0.9, half: 20 },
    },
  ];
}
