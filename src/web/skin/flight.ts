import type { Camera } from "./camera";

export interface Flight {
  from: Camera;
  to: Camera;
  start: number;
  ms: number;
}

const MIN_MS = 380;
const MAX_MS = 900;
const MS_PER_PX = 0.35;

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Duration grows with the screen distance, so a hop next door is quick and a cross-island trip stays followable. */
export function startFlight(from: Camera, to: Camera, now: number): Flight {
  const pixels = Math.hypot(to.x - from.x, to.y - from.y) * Math.min(from.zoom, to.zoom);
  return { from, to, start: now, ms: Math.max(MIN_MS, Math.min(MAX_MS, MIN_MS + pixels * MS_PER_PX)) };
}

/** Zoom interpolates in log space: a linear blend would spend most of the flight looking almost fully zoomed in. */
export function flightAt(flight: Flight, now: number): { camera: Camera; done: boolean } {
  const t = Math.max(0, Math.min(1, (now - flight.start) / flight.ms));
  if (t >= 1) return { camera: flight.to, done: true };
  const k = ease(t);
  const { from, to } = flight;
  return {
    camera: {
      x: from.x + (to.x - from.x) * k,
      y: from.y + (to.y - from.y) * k,
      zoom: from.zoom * (to.zoom / from.zoom) ** k,
    },
    done: false,
  };
}
