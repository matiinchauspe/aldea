import type { Cover, Size } from "./camera";
import type { Pt } from "./iso";

export interface Target {
  id: string;
  /** Where it sits on screen, in CSS pixels. */
  at: Pt;
}

export interface Arrow {
  /** The nearest of the group's targets, the one a click flies to. */
  id: string;
  x: number;
  y: number;
  /** Radians, pointing outward from the edge the arrow sits on. */
  angle: number;
  count: number;
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Margins for a view whose chrome has not been laid out. */
export const EDGE_INSETS: Insets = { top: 30, right: 64, bottom: 60, left: 34 };

/** Half the arrow plus its pulse ring, so the ring never touches the chrome the arrow stays clear of. */
export const CLEARANCE = 32;

export function insetsFor(size: Size, chrome: readonly Rect[], base: Insets = EDGE_INSETS): Insets {
  const insets = { ...base };
  for (const rect of chrome) {
    // A rect belongs to the edge it is closest to; a full-height panel is nearer in width than in height.
    const sides = [
      { side: "left", gap: rect.left, thick: rect.right - rect.left, reach: rect.right },
      { side: "right", gap: size.width - rect.right, thick: rect.right - rect.left, reach: size.width - rect.left },
      { side: "top", gap: rect.top, thick: rect.bottom - rect.top, reach: rect.bottom },
      { side: "bottom", gap: size.height - rect.bottom, thick: rect.bottom - rect.top, reach: size.height - rect.top },
    ] as const;
    const home = sides.reduce((a, b) => (b.gap < a.gap || (b.gap === a.gap && b.thick < a.thick) ? b : a));
    insets[home.side] = Math.max(insets[home.side], home.reach + CLEARANCE);
  }
  return insets;
}

type Side = "left" | "right" | "top" | "bottom";
const OUTWARD: Record<Side, number> = { right: 0, bottom: Math.PI / 2, left: Math.PI, top: -Math.PI / 2 };

const NO_COVER: Cover = { right: 0, bottom: 0 };

/**
 * One arrow per edge with off-screen targets, so a crowd reads as a count instead of a stack. A target under the
 * panel or the terminal is hidden, so it counts as off screen.
 */
export function edgeArrows(targets: readonly Target[], size: Size, insets: Insets = EDGE_INSETS, cover: Cover = NO_COVER): Arrow[] {
  // Insets wider than a narrow view would turn negative here and mirror every arrow across the centre.
  const halfW = Math.max(0, (size.width - insets.left - insets.right) / 2);
  const halfH = Math.max(0, (size.height - insets.top - insets.bottom) / 2);
  const cx = insets.left + halfW;
  const cy = insets.top + halfH;
  const groups = new Map<Side, { along: number; nearest: number; id: string; count: number }>();
  for (const { id, at } of targets) {
    if (at[0] >= 0 && at[0] <= size.width - cover.right && at[1] >= 0 && at[1] <= size.height - cover.bottom) continue;
    const dx = at[0] - cx;
    const dy = at[1] - cy;
    const sideways = dx === 0 ? Infinity : halfW / Math.abs(dx);
    const upright = dy === 0 ? Infinity : halfH / Math.abs(dy);
    const horizontal = sideways <= upright;
    const side: Side = horizontal ? (dx > 0 ? "right" : "left") : dy > 0 ? "bottom" : "top";
    const reach = horizontal ? sideways : upright;
    const along = horizontal ? cy + dy * reach : cx + dx * reach;
    const distance = Math.hypot(dx, dy);
    const group = groups.get(side);
    if (!group) groups.set(side, { along, nearest: distance, id, count: 1 });
    else {
      group.along += along;
      group.count++;
      if (distance < group.nearest) Object.assign(group, { nearest: distance, id });
    }
  }
  const arrows: Arrow[] = [];
  for (const [side, group] of groups) {
    const along = group.along / group.count;
    const [x, y] =
      side === "left" ? [insets.left, along] : side === "right" ? [size.width - insets.right, along] : side === "top" ? [along, insets.top] : [along, size.height - insets.bottom];
    arrows.push({ id: group.id, x, y, angle: OUTWARD[side], count: group.count });
  }
  return arrows;
}
