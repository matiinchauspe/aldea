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

/** The island's grass top: the diamond the screen must stay inside, in iso pixels. */
export interface Diamond {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
}

/** The prototype's opening scale: buildings readable, apprentices visible. */
export const OPENING_ZOOM = 0.78;

/** The farthest zoom at which the screen's corners still sit on the island. */
export function floorZoom(island: Diamond, size: Size): number {
  return size.width / 2 / island.halfW + size.height / 2 / island.halfH;
}

/**
 * Keeps every screen corner on the island. The view is a rectangle inside a diamond, so its centre
 * may roam a smaller diamond; past it, the centre slides along that diamond's edge.
 */
export function clampCamera(cam: Camera, island: Diamond, size: Size): Camera {
  const floor = floorZoom(island, size);
  const zoom = Math.max(floor, Math.min(MAX_ZOOM, cam.zoom));
  const room = Math.max(0, 1 - size.width / 2 / zoom / island.halfW - size.height / 2 / zoom / island.halfH);
  const u = (cam.x - island.cx) / island.halfW;
  const v = (cam.y - island.cy) / island.halfH;
  if (Math.abs(u) + Math.abs(v) <= room) return zoom === cam.zoom ? cam : { ...cam, zoom };
  const excess = (Math.abs(u) + Math.abs(v) - room) / 2;
  let au = Math.abs(u) - excess;
  let av = Math.abs(v) - excess;
  if (au < 0) [au, av] = [0, room];
  else if (av < 0) [au, av] = [room, 0];
  return { zoom, x: island.cx + Math.sign(u) * au * island.halfW, y: island.cy + Math.sign(v) * av * island.halfH };
}

export function openingCamera(at: Pt, island: Diamond, size: Size): Camera {
  return clampCamera({ x: at[0], y: at[1], zoom: OPENING_ZOOM }, island, size);
}
