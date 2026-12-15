import { iso, type Pt } from "./iso";
import type { Footprint } from "./layout";

type Ctx = CanvasRenderingContext2D;

const RISE = 96;
const CYCLE_MS = 6200;

/** A chimney's mouth in world pixels, matching where `chimney` stops drawing. */
export function chimneyMouth(f: Footprint, cx: number, cy: number): Pt {
  return iso(cx, cy, f.H + f.rh * 0.6 + 19);
}

/**
 * Puffs are a pure function of the clock, so a frame allocates nothing and a pause freezes them.
 * `warm` is how much lantern light reaches the plume: at night a plume would otherwise vanish into the dark grass.
 * `day` shades each puff's underside: a flat pale puff is lost against the pale cobbles in full sun.
 */
export function drawSmoke(ctx: Ctx, mouth: Pt, now: number, seed: number, puffs: number, dark: boolean, warm = 0, day = 0) {
  const body = dark ? "#6a645d" : "#e4e1da";
  const rim = dark ? "rgba(30,26,22,.55)" : "rgba(60,54,48,.55)";
  for (let i = 0; i < puffs; i++) {
    const k = (now / CYCLE_MS + seed + i / puffs) % 1;
    const alpha = (dark ? 0.9 : 0.92) * (1 - k) * Math.min(1, k / 0.1);
    const x = mouth[0] + k * 30 + Math.sin(k * 6 + seed * 9) * 4;
    const y = mouth[1] - k * RISE;
    const r = 3.5 + k * 13;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = rim;
    ctx.stroke();
    if (day > 0 && !dark) {
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = alpha * day;
      ctx.beginPath();
      ctx.arc(x + r * 0.3, y + r * 0.45, r * 0.85, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(96,90,84,.42)";
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    if (warm > 0) {
      ctx.globalAlpha = alpha * warm * 0.55 * (1 - k);
      ctx.fillStyle = "#ffb460";
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
