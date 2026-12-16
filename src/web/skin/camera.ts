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

export function toScreen(cam: Camera, p: Pt, size: Size): Pt {
  return [size.width / 2 + (p[0] - cam.x) * cam.zoom, size.height / 2 + (p[1] - cam.y) * cam.zoom];
}

export function toWorld(cam: Camera, s: Pt, size: Size): Pt {
  return [cam.x + (s[0] - size.width / 2) / cam.zoom, cam.y + (s[1] - size.height / 2) / cam.zoom];
}

/** Screen pixels the panel (on the right) and the terminal (at the bottom) lay over the map. */
export interface Cover {
  right: number;
  bottom: number;
}

export function framed(point: Pt, zoom: number, cover: Cover): Pt {
  return [point[0] + cover.right / 2 / zoom, point[1] + cover.bottom / 2 / zoom];
}

/** A drag moves the world with the cursor, so the camera goes the other way. */
export function panBy(cam: Camera, dx: number, dy: number): Camera {
  return { ...cam, x: cam.x - dx / cam.zoom, y: cam.y - dy / cam.zoom };
}

/** Pass the island's minZoom so the cursor point stays fixed down to the floor. */
export function zoomAt(cam: Camera, factor: number, sx: number, sy: number, size: Size, min = MIN_ZOOM): Camera {
  const zoom = Math.max(min, Math.min(MAX_ZOOM, cam.zoom * factor));
  const [wx, wy] = toWorld(cam, [sx, sy], size);
  return { zoom, x: wx - (sx - size.width / 2) / zoom, y: wy - (sy - size.height / 2) / zoom };
}

/** World pixels around the island that the fit view keeps free: the sea, and the soil under the rim. */
const FIT_PAD = { x: 240, y: 300 };

export function fitZoom(island: Rect, size: Size): number {
  const w = island.maxX - island.minX + FIT_PAD.x;
  const h = island.maxY - island.minY + FIT_PAD.y;
  return Math.max(MIN_ZOOM, Math.min(size.width / w, size.height / h));
}

const FIT_BREATH = 1.05;

export function fitCamera(island: Rect, size: Size): Camera {
  return {
    zoom: Math.min(MAX_ZOOM, fitZoom(island, size) * FIT_BREATH),
    x: (island.minX + island.maxX) / 2,
    y: (island.minY + island.maxY) / 2,
  };
}

/** 0.38 caps the floor: below that nothing is readable. */
export function minZoom(island: Rect, size: Size): number {
  return Math.max(MIN_ZOOM, Math.min(0.38, fitZoom(island, size) * 0.95));
}

/** The prototype's opening scale: buildings readable, apprentices visible. */
export const OPENING_ZOOM = 0.78;

 /** Centre stays in the island's box: the edge may show sea, never empty dark; the south-corner gate stays whole. */
export function clampCamera(cam: Camera, island: Rect, size: Size): Camera {
  const zoom = Math.max(minZoom(island, size), Math.min(MAX_ZOOM, cam.zoom));
  const x = Math.max(island.minX, Math.min(island.maxX, cam.x));
  const y = Math.max(island.minY, Math.min(island.maxY, cam.y));
  return zoom === cam.zoom && x === cam.x && y === cam.y ? cam : { zoom, x, y };
}

export function openingCamera(at: Pt, island: Rect, size: Size): Camera {
  return clampCamera({ x: at[0], y: at[1], zoom: OPENING_ZOOM }, island, size);
}
