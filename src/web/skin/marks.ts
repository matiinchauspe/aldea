import { overlap, type Box } from "./declutter";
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

export interface Mark {
  kind: "flag" | "banner";
  /** Screen pixels, at the foot of the pole. */
  at: Pt;
  color: string;
  depth: number;
  alpha: number;
}

/** `shapes` are in screen pixels. */
export interface Occluder {
  depth: number;
  shapes: Pt[][];
}

/** Padded 2: the 3.6 halo stroke reaches 1.8 past the cloth and the pole. */
function markBox({ kind, at: [x, y] }: Mark, scale: number): Box {
  const [w, h] = kind === "flag" ? [23, 36] : [14, 20];
  return { left: x - 2 * scale, top: y - (h + 2) * scale, width: (w + 4) * scale, height: (h + 4) * scale };
}

function boundsOf(shape: readonly Pt[]): Box {
  const xs = shape.map((p) => p[0]);
  const ys = shape.map((p) => p[1]);
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top };
}

export function hidersOf(mark: Mark, scale: number, occluders: readonly Occluder[]): Pt[][] {
  const box = markBox(mark, scale);
  return occluders.flatMap((o) => (o.depth > mark.depth ? o.shapes.filter((shape) => overlap(box, boundsOf(shape))) : []));
}

/**
 * Marks go on after the night tint so their colours hold at any hour, which puts them above the whole
 * world: each is cut out wherever a building or agent nearer the viewer stands, as depth order would have.
 */
export function drawMarks(ctx: Ctx, marks: readonly Mark[], occluders: readonly Occluder[], scale: number) {
  for (const mark of [...marks].sort((a, b) => a.depth - b.depth)) {
    ctx.save();
    for (const shape of hidersOf(mark, scale, occluders)) {
      ctx.beginPath();
      ctx.rect(-1e5, -1e5, 2e5, 2e5);
      shape.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.clip("evenodd");
    }
    ctx.globalAlpha = mark.alpha;
    (mark.kind === "flag" ? drawFlag : drawBanner)(ctx, mark.at, mark.color, scale);
    ctx.restore();
  }
}
