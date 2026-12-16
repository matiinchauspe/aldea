/** Tile coordinates on the ground plane; the skin decides how a tile is drawn. */
export interface Plot {
  x: number;
  y: number;
}

/** Radius of the first ring, in tiles: clear of the Town Square, which spans about 5. */
export const FIRST_RING = 9;
export const RING_STEP = 7;
const PLOT_SPACING = 7.5;

/** The avenue is a ~1.2-tile street along x = y; a Hall's half-diagonal is about 3, plus a gap. */
const AVENUE_CLEAR = 4.2;

/** The Forge and its yard, west of the Square, plus the reach of a Hall's yard either side of it. */
export const FORGE_BOX = { x0: -14.5, x1: -1.5, y0: -9.5, y1: 9.5 };

export function* ringSlots(): Generator<{ plot: Plot; ring: number }> {
  for (let ring = 0; ; ring++) {
    const radius = FIRST_RING + ring * RING_STEP;
    const capacity = Math.max(6, Math.floor((2 * Math.PI * radius) / PLOT_SPACING));
    for (let i = 0; i < capacity; i++) {
      const angle = (i / capacity) * 2 * Math.PI - Math.PI / 2 + (ring % 2) * (Math.PI / capacity);
      const plot = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
      const inForge = plot.x > FORGE_BOX.x0 && plot.x < FORGE_BOX.x1 && plot.y > FORGE_BOX.y0 && plot.y < FORGE_BOX.y1;
      const onAvenue = plot.x > 0 && Math.abs(plot.x - plot.y) / Math.SQRT2 < AVENUE_CLEAR;
      if (!inForge && !onAvenue) yield { plot, ring };
    }
  }
}

export function ringSlot(index: number): { plot: Plot; ring: number } {
  let n = 0;
  for (const slot of ringSlots()) if (n++ === index) return slot;
  throw new Error("unreachable: the ring generator never ends");
}

export function ringPlot(index: number): Plot {
  return ringSlot(index).plot;
}

const ringPlotsCache = new Map<number, Plot[]>();

/** Every plot a ring can hold, occupied or not, so what is drawn around them never depends on who lives there. */
export function ringPlots(ring: number): Plot[] {
  const cached = ringPlotsCache.get(ring);
  if (cached) return cached;
  const plots: Plot[] = [];
  for (const slot of ringSlots()) {
    if (slot.ring === ring) plots.push(slot.plot);
    else if (slot.ring > ring) break;
  }
  ringPlotsCache.set(ring, plots);
  return plots;
}

/** The ring lanes and the resource pockets share these gaps between one ring of plots and the next. */
export function bandRadius(band: number): number {
  return FIRST_RING - RING_STEP / 2 + band * RING_STEP;
}

export function polar(radius: number, angle: number): Plot {
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

/** Beyond the outermost ring in use, so growth pushes the Outskirts out rather than into a plot. */
export function outskirtsAt(rings: number): Plot {
  return polar(FIRST_RING + (Math.max(1, rings) - 1) * RING_STEP + 12, (3 * Math.PI) / 4);
}
