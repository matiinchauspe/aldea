import type { Sun } from "./daylight";
import { iso, type Pt } from "./iso";

type Ctx = CanvasRenderingContext2D;

/** A footprint on the ground whose shadow is the footprint swept along the sun. */
export interface BoxCaster {
  kind: "box";
  x: number;
  y: number;
  w: number;
  d: number;
  /** Shadow length in tiles per unit of sun. */
  reach: number;
}

/** A standing thing: a post, a bush, a person. Its shadow is a stretched ellipse from its foot. */
export interface BlobCaster {
  kind: "blob";
  x: number;
  y: number;
  reach: number;
  /** Half-width of the shadow, in pixels. */
  half: number;
}

export type Caster = BoxCaster | BlobCaster;

/** Applied to the outer pass: the second, longer pass at lower alpha is the soft penumbra. */
export const PENUMBRA = 1.18;

function cross(o: Pt, a: Pt, b: Pt) {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

export function hull(points: readonly Pt[]): Pt[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lower: Pt[] = [];
  const upper: Pt[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  for (const p of sorted.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

/** In iso pixels. */
export function boxShadow(box: BoxCaster, sun: Sun, layer = 1): Pt[] {
  const corners: Pt[] = [[box.x, box.y], [box.x + box.w, box.y], [box.x + box.w, box.y + box.d], [box.x, box.y + box.d]];
  const k = box.reach * layer;
  const tips = corners.map(([x, y]): Pt => [x + sun.dx * k, y + sun.dy * k]);
  return hull([...corners, ...tips]).map(([x, y]) => iso(x, y));
}

export interface Blob {
  cx: number;
  cy: number;
  angle: number;
  rx: number;
  ry: number;
}

export function blobShadow(blob: BlobCaster, sun: Sun, layer = 1): Blob {
  const foot = iso(blob.x, blob.y);
  const tip = iso(blob.x + sun.dx * blob.reach * layer, blob.y + sun.dy * blob.reach * layer);
  return {
    cx: (foot[0] + tip[0]) / 2,
    cy: (foot[1] + tip[1]) / 2,
    angle: Math.atan2(tip[1] - foot[1], tip[0] - foot[0]),
    rx: Math.hypot(tip[0] - foot[0], tip[1] - foot[1]) / 2 + blob.half,
    ry: blob.half,
  };
}

/** One path per pass so overlapping shadows do not darken each other. */
export function drawShadows(ctx: Ctx, sun: Sun, casters: readonly Caster[]): void {
  if (sun.strength < 0.01) return;
  for (const layer of [1, PENUMBRA]) {
    ctx.beginPath();
    for (const caster of casters) {
      if (caster.kind === "box") {
        const poly = boxShadow(caster, sun, layer);
        poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
      } else {
        const b = blobShadow(caster, sun, layer);
        ctx.moveTo(b.cx + Math.cos(b.angle) * b.rx, b.cy + Math.sin(b.angle) * b.rx);
        ctx.ellipse(b.cx, b.cy, b.rx, b.ry, b.angle, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = `rgba(28,38,14,${layer === 1 ? sun.strength : sun.strength * 0.45})`;
    ctx.fill("nonzero");
  }
}
