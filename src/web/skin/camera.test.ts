import { describe, expect, test } from "bun:test";
import { clampCamera, fitCamera, MAX_ZOOM, MIN_ZOOM, panBy, toScreen, toWorld, zoomAt } from "./camera";

const size = { width: 1000, height: 600 };

describe("camera", () => {
  test("zooming by the wheel keeps the world point under the cursor still", () => {
    const cam = { x: 120, y: -40, zoom: 1 };
    const cursor: [number, number] = [740, 210];
    const before = toWorld(cam, cursor, size);
    const zoomed = zoomAt(cam, 1.6, cursor[0], cursor[1], size);
    const after = toWorld(zoomed, cursor, size);
    expect(zoomed.zoom).toBeCloseTo(1.6);
    expect(after[0]).toBeCloseTo(before[0]);
    expect(after[1]).toBeCloseTo(before[1]);
  });

  test("zoom never leaves its range", () => {
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, 1e6, 0, 0, size).zoom).toBe(MAX_ZOOM);
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, 1e-6, 0, 0, size).zoom).toBe(MIN_ZOOM);
  });

  test("a drag carries the world with the cursor", () => {
    const cam = { x: 0, y: 0, zoom: 2 };
    const world: [number, number] = [30, 10];
    const start = toScreen(cam, world, size);
    const panned = panBy(cam, 40, -20);
    const end = toScreen(panned, world, size);
    expect(end[0] - start[0]).toBeCloseTo(40);
    expect(end[1] - start[1]).toBeCloseTo(-20);
  });

  test("fitting frames the bounds inside the screen", () => {
    const bounds = { minX: -800, maxX: 800, minY: -300, maxY: 500 };
    const cam = fitCamera(bounds, size);
    const [left] = toScreen(cam, [bounds.minX, 0], size);
    const [right] = toScreen(cam, [bounds.maxX, 0], size);
    expect(left).toBeGreaterThanOrEqual(0);
    expect(right).toBeLessThanOrEqual(size.width);
  });

  test("the centre cannot be dragged off the island", () => {
    const bounds = { minX: -100, maxX: 100, minY: -50, maxY: 50 };
    expect(clampCamera({ x: 900, y: -900, zoom: 1 }, bounds)).toEqual({ x: 100, y: -50, zoom: 1 });
  });
});
