import { describe, expect, test } from "bun:test";
import {
  clampCamera,
  fitCamera,
  GATE_APRON,
  floorZoom,
  MAX_ZOOM,
  OPENING_ZOOM,
  openingCamera,
  panBy,
  toScreen,
  toWorld,
  zoomAt,
  type Camera,
  type Diamond,
  type Size,
} from "./camera";

const size = { width: 1000, height: 600 };
const island: Diamond = { cx: 0, cy: 0, halfW: 64 * 40, halfH: 32 * 40 };

function reach(cam: Camera, d: Diamond, s: Size): number {
  let worst = 0;
  for (const corner of [[0, 0], [s.width, 0], [0, s.height], [s.width, s.height]] as const) {
    const [x, y] = toWorld(cam, [corner[0], corner[1]], s);
    worst = Math.max(worst, Math.abs(x - d.cx) / d.halfW + Math.abs(y - d.cy) / d.halfH);
  }
  return worst;
}

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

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

  test("zoom never goes past the close end", () => {
    expect(zoomAt({ x: 0, y: 0, zoom: 1 }, 1e6, 0, 0, size).zoom).toBe(MAX_ZOOM);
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
});

describe("the island's edge stays off screen", () => {
  test("at the floor zoom the screen's corners touch the island's edge exactly", () => {
    const cam = { x: island.cx, y: island.cy, zoom: floorZoom(island, size) };
    expect(reach(cam, island, size)).toBeCloseTo(1, 6);
  });

  test("no pan or zoom, at any screen size, shows past the island's edge", () => {
    const random = seeded(7);
    for (let i = 0; i < 2000; i++) {
      const s = { width: 320 + random() * 2400, height: 240 + random() * 1400 };
      const wild = { x: (random() * 2 - 1) * 6000, y: (random() * 2 - 1) * 3000, zoom: 0.01 + random() * 4 };
      expect(reach(clampCamera(wild, island, s), island, s)).toBeLessThanOrEqual(1 + 1e-9);
    }
  });

  test("a camera already inside is left where it is", () => {
    const cam = { x: 300, y: -120, zoom: 1.2 };
    expect(clampCamera(cam, island, size)).toEqual(cam);
  });

  test("a pan past the edge slides along it rather than snapping back to the middle", () => {
    const zoom = 1;
    const far = clampCamera({ x: 99999, y: 0, zoom }, island, size);
    expect(far.zoom).toBe(zoom);
    expect(far.y).toBeCloseTo(0);
    expect(far.x).toBeGreaterThan(island.halfW * 0.5);
    expect(reach(far, island, size)).toBeCloseTo(1, 6);
  });

  test("zooming out stops at the floor", () => {
    const out = clampCamera(zoomAt({ x: 0, y: 0, zoom: 1 }, 1e-6, 500, 300, size), island, size);
    expect(out.zoom).toBeCloseTo(floorZoom(island, size));
  });

  test("a wider screen needs a closer floor", () => {
    expect(floorZoom(island, { width: 2000, height: 600 })).toBeGreaterThan(floorZoom(island, size));
  });
});

describe("the opening framing", () => {
  test("opens at the prototype's scale, centred where asked", () => {
    const cam = openingCamera([40, -20], island, size);
    expect(cam).toEqual({ x: 40, y: -20, zoom: OPENING_ZOOM });
  });

  test("on an island too small for that scale, opens at the floor instead", () => {
    const small: Diamond = { cx: 0, cy: 0, halfW: 64 * 10, halfH: 32 * 10 };
    const cam = openingCamera([0, 0], small, size);
    expect(cam.zoom).toBeCloseTo(floorZoom(small, size));
    expect(reach(cam, small, size)).toBeLessThanOrEqual(1 + 1e-9);
  });
});

describe("the gate stays reachable", () => {
  const gate: [number, number] = [0, 0.58 * island.halfH];
  const bottomOf = (cam: Camera, s: Size) => toWorld(cam, [0, s.height], s)[1];

  test("at any zoom and screen size, panning down brings the gate and its apron into view", () => {
    const random = seeded(11);
    for (let i = 0; i < 1000; i++) {
      const s = { width: 320 + random() * 2400, height: 240 + random() * 1400 };
      const zoom = floorZoom(island, s) + random() * (MAX_ZOOM - floorZoom(island, s));
      const down = clampCamera({ x: 0, y: 99999, zoom }, island, s, gate);
      expect(bottomOf(down, s)).toBeGreaterThanOrEqual(gate[1] + GATE_APRON / zoom - 1e-6);
    }
  });

  test("without the gate the same pan stops short of it", () => {
    const down = clampCamera({ x: 0, y: 99999, zoom: 0.5 }, island, size);
    expect(bottomOf(down, size)).toBeLessThan(gate[1] + GATE_APRON);
  });

  test("the top corners keep the island's edge off screen", () => {
    const random = seeded(5);
    for (let i = 0; i < 2000; i++) {
      const s = { width: 320 + random() * 2400, height: 240 + random() * 1400 };
      const wild = { x: (random() * 2 - 1) * 6000, y: (random() * 2 - 1) * 3000, zoom: 0.01 + random() * 4 };
      const cam = clampCamera(wild, island, s, gate);
      for (const corner of [[0, 0], [s.width, 0]] as const) {
        const [x, y] = toWorld(cam, [corner[0], corner[1]], s);
        if (y > island.cy) continue;
        expect(Math.abs(x - island.cx) / island.halfW + Math.abs(y - island.cy) / island.halfH).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  test("a camera already inside the room is left where it is", () => {
    const cam = { x: 100, y: 50, zoom: 1.2 };
    expect(clampCamera(cam, island, size, gate)).toEqual(cam);
  });

  test("an opening on the gate's side of the island keeps its zoom", () => {
    expect(openingCamera([60, -10], island, size, gate).zoom).toBe(OPENING_ZOOM);
  });
});
