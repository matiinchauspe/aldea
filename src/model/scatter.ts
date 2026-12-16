export interface Plot {
  x: number;
  y: number;
}

/** The Forge and its yard, west of the Square, plus the reach of a Hall's yard either side of it. */
export const FORGE_BOX = { x0: -14.5, x1: -1.5, y0: -9.5, y1: 9.5 };

const BAND_START = 5.5;
const BAND_WIDTH = 7;
/** Clear of the Town Square, which spans about 5, and of the Market's label. */
const INNERMOST = 8.5;
/** Centre to centre: a Hall's yard, the lane beside it and a neighbour's yard all fit between two plots. */
export const MIN_SEPARATION = 8.4;
/** The largest building's half-footprint plus a margin: what a plot reserves around its centre. */
export const PLOT_BOX = { x: 2.9, y: 2.5 };
/** The avenue is a ~1.2-tile street along x = y; a Hall's half-diagonal is about 3, plus a gap. */
const AVENUE_CLEAR = 4.2;
/** Misses per tile of band that mean the disc is full. */
const GIVE_UP_PER_AREA = 1.0;

export function bandRadius(band: number): number {
  return BAND_START + band * BAND_WIDTH;
}

export function polar(radius: number, angle: number): Plot {
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

/** Beyond the outermost band in use, so growth pushes the Outskirts out rather than into a plot. */
export function outskirtsAt(world: number): Plot {
  return polar(bandRadius(Math.max(1, world)) + 8.5, (3 * Math.PI) / 4);
}

/** The project name seeds its position, so arrival order never matters. */
export function seedOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Mulberry32, so a band's throws are the same on every machine and every reload. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const inForgeBox = (at: Plot, pad = 0): boolean =>
  at.x > FORGE_BOX.x0 - pad && at.x < FORGE_BOX.x1 + pad && at.y > FORGE_BOX.y0 - pad && at.y < FORGE_BOX.y1 + pad;

/** A plot's whole reserved box, not just its centre: the Forge's yard must stay clear of a neighbour's wall. */
const boxHitsForge = (at: Plot): boolean =>
  at.x + PLOT_BOX.x > FORGE_BOX.x0 && at.x - PLOT_BOX.x < FORGE_BOX.x1 && at.y + PLOT_BOX.y > FORGE_BOX.y0 && at.y - PLOT_BOX.y < FORGE_BOX.y1;

const far = (at: Plot) => (p: Plot) => Math.hypot(p.x - at.x, p.y - at.y) >= MIN_SEPARATION;

export const onAvenue = (at: Plot, half: number): boolean => at.x > 0 && Math.abs(at.x - at.y) / Math.SQRT2 < half;

export interface Slot {
  plot: Plot;
  band: number;
}

const bands: Plot[][] = [];
const flat: Slot[] = [];

/**
 * One band of the Poisson disc. A band is thrown after every band inside it and never looks outward, so the
 * plots of the first n bands are the same whatever the world grows to.
 */
function throwBand(band: number): Plot[] {
  const inner = Math.max(bandRadius(band), INNERMOST);
  const outer = bandRadius(band + 1);
  const rnd = seeded(seedOf(`band:${band}`));
  const giveUp = Math.max(60, Math.ceil(Math.PI * (outer * outer - inner * inner) * GIVE_UP_PER_AREA));
  const placed: Plot[] = [];
  const all = () => [...(bands[band - 1] ?? []), ...placed];
  for (let misses = 0; misses < giveUp; ) {
    const radius = Math.sqrt(inner * inner + rnd() * (outer * outer - inner * inner));
    const at = polar(radius, rnd() * 2 * Math.PI);
    const free =
      !onAvenue(at, AVENUE_CLEAR) &&
      !boxHitsForge(at) &&
      all().every(far(at)) &&
      (bands[band - 2] ?? []).every(far(at));
    if (free) {
      placed.push(at);
      misses = 0;
    } else misses++;
  }
  return placed;
}

/** Every plot a band can hold, occupied or not, so what is drawn around them never depends on who lives there. */
export function scatterPlots(band: number): Plot[] {
  while (bands.length <= band) {
    bands.push(throwBand(bands.length));
    for (const plot of bands.at(-1)!) flat.push({ plot, band: bands.length - 1 });
  }
  return bands[band]!;
}

export function scatterSlot(index: number): Slot {
  for (let band = bands.length; flat.length <= index; band++) scatterPlots(band);
  return flat[index]!;
}

export function scatterPlot(index: number): Plot {
  return scatterSlot(index).plot;
}

export function scatterIndexOf(plot: Plot): number {
  for (let i = 0; i < flat.length; i++) if (flat[i]!.plot.x === plot.x && flat[i]!.plot.y === plot.y) return i;
  return -1;
}
