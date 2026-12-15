import type { Size } from "./camera";
import type { Pt } from "./iso";

export interface Target {
  id: string;
  /** Where it sits on screen, in CSS pixels. */
  at: Pt;
}

export interface Arrow {
  id: string;
  x: number;
  y: number;
  /** Radians, pointing from the view's centre towards the target. */
  angle: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Clear of the zoom buttons at the right and the log and key hints along the bottom, which all sit on the canvas. */
export const EDGE_INSETS: Insets = { top: 30, right: 64, bottom: 60, left: 34 };

/** One arrow per target that is off the screen, parked on the border of the inset view along the line to it. */
export function edgeArrows(targets: readonly Target[], size: Size, insets: Insets = EDGE_INSETS): Arrow[] {
  const halfW = (size.width - insets.left - insets.right) / 2;
  const halfH = (size.height - insets.top - insets.bottom) / 2;
  const cx = insets.left + halfW;
  const cy = insets.top + halfH;
  const arrows: Arrow[] = [];
  for (const { id, at } of targets) {
    if (at[0] >= 0 && at[0] <= size.width && at[1] >= 0 && at[1] <= size.height) continue;
    const dx = at[0] - cx;
    const dy = at[1] - cy;
    const reach = Math.min(dx === 0 ? Infinity : halfW / Math.abs(dx), dy === 0 ? Infinity : halfH / Math.abs(dy));
    arrows.push({ id, x: cx + dx * reach, y: cy + dy * reach, angle: Math.atan2(dy, dx) });
  }
  return arrows;
}
