import type { Pt, Rect } from "./iso";

/** No rotation, ever. */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface Size {
  width: number;
  height: number;
}

export const MIN_ZOOM = 0.12;
export const MAX_ZOOM = 3;

const clampZoom = (zoom: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));

export function toScreen(cam: Camera, p: Pt, size: Size): Pt {
  return [size.width / 2 + (p[0] - cam.x) * cam.zoom, size.height / 2 + (p[1] - cam.y) * cam.zoom];
}

export function toWorld(cam: Camera, s: Pt, size: Size): Pt {
  return [cam.x + (s[0] - size.width / 2) / cam.zoom, cam.y + (s[1] - size.height / 2) / cam.zoom];
}

/** A drag moves the world with the cursor, so the camera goes the other way. */
export function panBy(cam: Camera, dx: number, dy: number): Camera {
  return { ...cam, x: cam.x - dx / cam.zoom, y: cam.y - dy / cam.zoom };
}

export function zoomAt(cam: Camera, factor: number, sx: number, sy: number, size: Size): Camera {
  const zoom = clampZoom(cam.zoom * factor);
  const [wx, wy] = toWorld(cam, [sx, sy], size);
  return { zoom, x: wx - (sx - size.width / 2) / zoom, y: wy - (sy - size.height / 2) / zoom };
}

export function fitCamera(bounds: Rect, size: Size): Camera {
  const zoom = clampZoom(
    Math.min((size.width * 0.94) / (bounds.maxX - bounds.minX), (size.height * 0.92) / (bounds.maxY - bounds.minY)),
  );
  return { zoom, x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 };
}

export interface Diamond {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
}

/** The prototype's opening scale: buildings readable, apprentices visible. */
export const OPENING_ZOOM = 0.78;

export function floorZoom(island: Diamond, size: Size): number {
  return size.width / 2 / island.halfW + size.height / 2 / island.halfH;
}

/** Screen pixels kept below the gate, so its sign, counts chip and the first road past it are whole. */
export const GATE_APRON = 80;

interface Plane {
  nx: number;
  ny: number;
  limit: number;
}

const plane = (nx: number, ny: number, limit: number): Plane => {
  const norm = Math.hypot(nx, ny);
  return { nx: nx / norm, ny: ny / norm, limit: limit / norm };
};

const dot = (p: Plane, x: number, y: number) => p.nx * x + p.ny * y;

/** The nearest point of the region to `from`: itself, else the nearest edge point, else a corner. */
function nearestInside(from: Pt, planes: Plane[], fallback: Pt): Pt {
  const slack = 1e-9;
  const holds = (x: number, y: number) => planes.every((p) => dot(p, x, y) <= p.limit + slack * (1 + Math.abs(p.limit)));
  if (holds(from[0], from[1])) return from;
  let best: Pt | undefined;
  let bestD = Infinity;
  const offer = (x: number, y: number) => {
    const d = (x - from[0]) ** 2 + (y - from[1]) ** 2;
    if (holds(x, y) && d < bestD) [best, bestD] = [[x, y], d];
  };
  for (const p of planes) {
    const over = dot(p, from[0], from[1]) - p.limit;
    offer(from[0] - p.nx * over, from[1] - p.ny * over);
  }
  for (let i = 0; i < planes.length; i++) {
    for (let j = i + 1; j < planes.length; j++) {
      const a = planes[i]!;
      const b = planes[j]!;
      const det = a.nx * b.ny - a.ny * b.nx;
      if (Math.abs(det) < 1e-12) continue;
      offer((a.limit * b.ny - a.ny * b.limit) / det, (a.nx * b.limit - a.limit * b.nx) / det);
    }
  }
  return best ?? fallback;
}

/**
 * Keeps every screen corner on the island. The view is a rectangle inside a diamond, so its centre
 * may roam a smaller region; past it, the centre slides along that region's edge.
 *
 * The gate stands near the diamond's south corner, where the island is too narrow for the view's
 * bottom corners to reach below it. With `gate`, the south corner is pushed down just far enough at this zoom
 * that the view's bottom can sit GATE_APRON below the gate, so the sea shows past the gate and nowhere else.
 */
export function clampCamera(cam: Camera, island: Diamond, size: Size, gate?: Pt): Camera {
  const floor = floorZoom(island, size);
  const zoom = Math.max(floor, Math.min(MAX_ZOOM, cam.zoom));
  const halfView = { w: size.width / 2 / zoom, h: size.height / 2 / zoom };
  const reachW = halfView.w / island.halfW;
  let halfS = island.halfH;
  if (gate) {
    const bottom = gate[1] + GATE_APRON / zoom - island.cy;
    halfS = Math.max(halfS, bottom / (1 - reachW));
  }
  const north = 1 - reachW - halfView.h / island.halfH;
  const south = 1 - reachW - halfView.h / halfS;
  const planes: Plane[] = [
    plane(1 / island.halfW, -1 / island.halfH, north),
    plane(-1 / island.halfW, -1 / island.halfH, north),
    plane(1 / island.halfW, 1 / halfS, south),
    plane(-1 / island.halfW, 1 / halfS, south),
  ];
  const at = nearestInside([cam.x - island.cx, cam.y - island.cy], planes, [0, 0]);
  const x = island.cx + at[0];
  const y = island.cy + at[1];
  return zoom === cam.zoom && x === cam.x && y === cam.y ? cam : { zoom, x, y };
}

export function openingCamera(at: Pt, island: Diamond, size: Size, gate?: Pt): Camera {
  return clampCamera({ x: at[0], y: at[1], zoom: OPENING_ZOOM }, island, size, gate);
}
