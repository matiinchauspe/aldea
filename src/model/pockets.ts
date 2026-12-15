import type { Activity } from "./activity";
import { bandRadius, FORGE_BOX, polar, ringPlots, type Plot } from "./rings";

export type Resource = "grove" | "outcrop" | "pond";
const RESOURCES: Resource[] = ["grove", "outcrop", "pond"];

export interface Pocket {
  id: string;
  kind: Resource;
  at: Plot;
}

export const MARKET: Plot = { x: 2.4, y: -2.4 };

/** Pockets and workshops measure reach from the door, not the plot centre. */
const DOOR_OFFSET = 2.4;
export const doorOf = (plot: Plot): Plot => ({ x: plot.x, y: plot.y + DOOR_OFFSET });

/** Arc length between neighbouring pocket sites, so each kind recurs every third pocket. */
const POCKET_ARC = 4.2;
/** Sites alternate either side of the ring lane that runs down the middle of a band. */
const LANE_SIDE = 0.6;
/** The footprint of the largest building plus the pocket's own radius. */
const KEEP_OFF = { x: 2.9, y: 2.5 };
const AVENUE_HALF_WIDTH = 1.8;
const FORGE_MARGIN = 0.8;

export const POCKET_SPOTS = 6;
export const REACH = 10.5;

function blocked(at: Plot, band: number): boolean {
  if (at.x > FORGE_BOX.x0 - FORGE_MARGIN && at.x < FORGE_BOX.x1 + FORGE_MARGIN && at.y > FORGE_BOX.y0 - FORGE_MARGIN && at.y < FORGE_BOX.y1 + FORGE_MARGIN) {
    return true;
  }
  if (at.x > 0 && Math.abs(at.x - at.y) / Math.SQRT2 < AVENUE_HALF_WIDTH) return true;
  for (const ring of [band - 1, band]) {
    for (const plot of ringPlots(ring)) {
      if (Math.abs(at.x - plot.x) < KEEP_OFF.x && Math.abs(at.y - plot.y) < KEEP_OFF.y) return true;
    }
  }
  return false;
}

/** Never behind the Forge: one depth key would paint the pocket over its roof. */
const FORGE_POCKETS: Pocket[] = (
  [
    ["grove", -9, -7.6],
    ["outcrop", -6.5, -7.6],
    ["pond", -4, -7.6],
    ["grove", -9, 7.6],
    ["outcrop", -6.5, 7.6],
    ["pond", -4, 7.6],
  ] as const
).map(([kind, x, y], i) => ({ id: `f.${i}`, kind, at: { x, y } }));

const cache = new Map<number, Pocket[]>();

/** They depend on the band alone, never on who has a plot, so a new project never moves one. */
export function pocketsFor(rings: number): Pocket[] {
  const cached = cache.get(rings);
  if (cached) return cached;
  const pockets: Pocket[] = [...FORGE_POCKETS];
  for (let band = 1; band <= rings; band++) {
    const radius = bandRadius(band);
    const sites = Math.floor((2 * Math.PI * radius) / POCKET_ARC);
    let kept = 0;
    for (let i = 0; i < sites; i++) {
      const angle = (i / sites) * 2 * Math.PI + (band % 2) * (Math.PI / sites);
      const at = polar(radius + (i % 2 === 0 ? -LANE_SIDE : LANE_SIDE), angle);
      if (blocked(at, band)) continue;
      pockets.push({ id: `${band}.${kept}`, kind: RESOURCES[kept % RESOURCES.length]!, at });
      kept++;
    }
  }
  cache.set(rings, pockets);
  return pockets;
}

/** Only these are worked, so only these get a trail and a clearing; the rest of the band stays forest. */
export function reachedPockets(rings: number, plots: readonly Plot[]): Pocket[] {
  const doors = plots.map(doorOf);
  return pocketsFor(rings).filter((p) => doors.some((d) => Math.hypot(p.at.x - d.x, p.at.y - d.y) <= REACH));
}

const OVERFLOW_ANGLE: Record<Resource, number> = { grove: 0, outcrop: Math.PI, pond: Math.PI / 2 };
const OVERFLOW_BEYOND = 5.5;

export function overflowFor(kind: Resource, rings: number): Pocket {
  return { id: `edge.${kind}`, kind, at: polar(bandRadius(rings) + OVERFLOW_BEYOND, OVERFLOW_ANGLE[kind]) };
}

export const RESOURCE_OF: Partial<Record<Activity, Resource>> = { read: "grove", run: "outcrop", web: "pond" };

export function spotAround(center: Plot, n: number): Plot {
  if (n === 0) return { x: center.x + 0.9, y: center.y + 0.5 };
  let ring = 1;
  let left = n - 1;
  while (left >= ring * 6) {
    left -= ring * 6;
    ring++;
  }
  const angle = (left / (ring * 6)) * 2 * Math.PI + ring;
  return { x: center.x + Math.cos(angle) * (0.9 + ring * 0.9), y: center.y + Math.sin(angle) * (0.9 + ring * 0.9) * 0.8 };
}
