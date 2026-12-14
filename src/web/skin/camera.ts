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

export function clampCamera(cam: Camera, bounds: Rect): Camera {
  return {
    ...cam,
    x: Math.max(bounds.minX, Math.min(bounds.maxX, cam.x)),
    y: Math.max(bounds.minY, Math.min(bounds.maxY, cam.y)),
  };
}
