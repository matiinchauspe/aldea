import type { Pt } from "./iso";

type Ctx = CanvasRenderingContext2D;

export const MARK_DARK = "#2b2520";
export const MARK_CREAM = "#fff8ea";

/** Below this zoom a mark stops shrinking with the world, so a far camp's banner still reads. */
const MARK_MIN_ZOOM = 1.2;

export const markScale = (zoom: number) => Math.max(zoom, MARK_MIN_ZOOM);

function cloth(ctx: Ctx, color: string, scale: number, path: () => void) {
  path();
  ctx.lineJoin = "round";
  // The cream halo goes down first and the fill covers its inner half, so the colour keeps its full area:
  // a dark colour stands out from the ground by the halo, a light one by the thin dark edge.
  ctx.strokeStyle = MARK_CREAM;
  ctx.lineWidth = 3.6 * scale;
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = MARK_DARK;
  ctx.lineWidth = 1 * scale;
  ctx.stroke();
}

export function drawFlag(ctx: Ctx, at: Pt, color: string, scale: number) {
  const [x, y] = at;
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = MARK_DARK;
  ctx.lineWidth = 2.4 * scale;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 34 * scale);
  ctx.stroke();
  cloth(ctx, color, scale, () => {
    ctx.beginPath();
    ctx.moveTo(x, y - 34 * scale);
    ctx.quadraticCurveTo(x + 11 * scale, y - 36 * scale, x + 23 * scale, y - 31 * scale);
    ctx.lineTo(x + 23 * scale, y - 20 * scale);
    ctx.quadraticCurveTo(x + 11 * scale, y - 25 * scale, x, y - 22 * scale);
    ctx.closePath();
  });
  ctx.restore();
}

/** Smaller than a workshop's flag, so a building still reads as the larger. */
export function drawBanner(ctx: Ctx, at: Pt, color: string, scale: number) {
  const [x, y] = at;
  ctx.save();
  ctx.lineCap = "round";
  ctx.strokeStyle = MARK_DARK;
  ctx.lineWidth = 2 * scale;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 20 * scale);
  ctx.stroke();
  cloth(ctx, color, scale, () => {
    ctx.beginPath();
    ctx.moveTo(x, y - 20 * scale);
    ctx.lineTo(x + 14 * scale, y - 16 * scale);
    ctx.lineTo(x, y - 11 * scale);
    ctx.closePath();
  });
  ctx.restore();
}
