import { iso, type Pt } from "./iso";
import type { Footprint } from "./layout";

type Ctx = CanvasRenderingContext2D;

const RISE = 54;
const CYCLE_MS = 4600;

/** A chimney's mouth in world pixels, matching where `chimney` stops drawing. */
export function chimneyMouth(f: Footprint, cx: number, cy: number): Pt {
  return iso(cx, cy, f.H + f.rh * 0.6 + 19);
}

/** Puffs are a pure function of the clock, so a frame allocates nothing and a pause freezes them. */
export function drawSmoke(ctx: Ctx, mouth: Pt, now: number, seed: number, puffs: number, dark: boolean) {
  ctx.fillStyle = dark ? "#5c5650" : "#ece9e2";
  for (let i = 0; i < puffs; i++) {
    const k = (now / CYCLE_MS + seed + i / puffs) % 1;
    const fade = Math.min(1, k / 0.12);
    ctx.globalAlpha = (dark ? 0.6 : 0.5) * (1 - k) * fade;
    ctx.beginPath();
    ctx.arc(mouth[0] + k * 18 + Math.sin(k * 6 + seed * 9) * 3, mouth[1] - k * RISE, 2.5 + k * 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
