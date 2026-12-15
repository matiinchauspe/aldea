import { describe, expect, test } from "bun:test";
import {
  clampCamera,
  fitCamera,
  fitZoom,
  framed,
  MAX_ZOOM,
  MIN_ZOOM,
  minZoom,
  OPENING_ZOOM,
  openingCamera,
  panBy,
  toScreen,
  toWorld,
  zoomAt,
  type Camera,
  type Size,
} from "./camera";
import { iso } from "./iso";
import { entrance, islandBounds, islandRadius } from "./layout";

const size = { width: 1000, height: 600 };
const empty = { workshops: [], outskirts: { x: 0, y: 0 } } as never;
const island = islandBounds(islandRadius(empty));
const gate = (() => {
  const g = entrance(empty);
  return iso(g.x, g.y);
})();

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

const screens = [
  { width: 1440, height: 900 },
  { width: 1000, height: 600 },
  { width: 390, height: 780 },
  { width: 2560, height: 1300 },
];
const radii = [22, 28, 40, 70];

/** The screen rectangle the camera shows, in world pixels. */
function view(cam: Camera, s: Size) {
  const [x0, y0] = toWorld(cam, [0, 0], s);
  const [x1, y1] = toWorld(cam, [s.width, s.height], s);
  return { x0, y0, x1, y1 };
}

describe("the fit view", () => {
  test("frames the island whole, with sea above and below, wherever the absolute floor allows", () => {
    for (const radius of radii) {
      const rim = islandBounds(radius);
      for (const s of screens) {
        if (fitZoom(rim, s) === MIN_ZOOM) continue;
        const v = view(fitCamera(rim, s), s);
        // The 1.05 closeness trims a hair of the corner tips on a width-bound screen, as the prototype's does.
        expect(v.x1 - v.x0).toBeGreaterThan((rim.maxX - rim.minX) * 0.97);
        expect(v.y1 - v.y0).toBeGreaterThan((rim.maxY - rim.minY) * 0.97);
        expect(v.y1).toBeGreaterThan(rim.maxY);
        expect(v.y0).toBeLessThan(rim.minY);
      }
    }
  });

  test("sits a touch closer than the island's whole, as the prototype does", () => {
    const s = screens[0]!;
    expect(fitCamera(island, s).zoom).toBeCloseTo(fitZoom(island, s) * 1.05);
  });

  test("centres on the island", () => {
    const cam = fitCamera(island, screens[0]!);
    expect(cam.x).toBeCloseTo((island.minX + island.maxX) / 2);
    expect(cam.y).toBeCloseTo((island.minY + island.maxY) / 2);
  });

  test("keeps the gate's foot inside the view, whatever the island", () => {
    for (const radius of radii) {
      const rim = islandBounds(radius);
      const g = iso(radius - 5, radius - 5);
      for (const s of screens) {
        const cam = fitCamera(rim, s);
        const [, y] = toScreen(cam, [g[0], g[1]], s);
        expect(y).toBeGreaterThan(0);
        // The gate stands near the island's south corner, so on a wide island only its foot is near the edge.
        expect(y).toBeLessThan(s.height - 36);
      }
    }
  });

  test("survives the clamp unchanged", () => {
    for (const radius of radii) {
      for (const s of screens) {
        const rim = islandBounds(radius);
        const cam = fitCamera(rim, s);
        expect(clampCamera(cam, rim, s)).toEqual(cam);
      }
    }
  });
});

describe("the minimum zoom", () => {
  test("is the lesser of 0.38 and just under the fit scale", () => {
    const s = screens[0]!;
    expect(minZoom(island, s)).toBeCloseTo(Math.min(0.38, fitZoom(island, s) * 0.95));
  });

  test("never lets the fit view sit below it", () => {
    for (const radius of radii) {
      for (const s of screens) {
        const rim = islandBounds(radius);
        expect(fitCamera(rim, s).zoom).toBeGreaterThanOrEqual(minZoom(rim, s));
      }
    }
  });

  test("never drops below the absolute floor, even on a vast island", () => {
    expect(minZoom(islandBounds(400), screens[0]!)).toBe(MIN_ZOOM);
  });

  test("zooming out stops there, and zooming the cursor's point stays put on the way", () => {
    const s = screens[0]!;
    const out = zoomAt({ x: 0, y: 0, zoom: 1 }, 1e-6, 300, 200, s, minZoom(island, s));
    expect(out.zoom).toBeCloseTo(minZoom(island, s));
    expect(clampCamera(out, island, s).zoom).toBeCloseTo(minZoom(island, s));
  });
});

describe("the box clamp", () => {
  test("keeps the centre inside the island's bounding box, at any zoom and screen", () => {
    const random = seeded(7);
    for (let i = 0; i < 2000; i++) {
      const s = { width: 320 + random() * 2400, height: 240 + random() * 1400 };
      const wild = { x: (random() * 2 - 1) * 9000, y: (random() * 2 - 1) * 5000, zoom: 0.01 + random() * 4 };
      const cam = clampCamera(wild, island, s);
      expect(cam.x).toBeGreaterThanOrEqual(island.minX);
      expect(cam.x).toBeLessThanOrEqual(island.maxX);
      expect(cam.y).toBeGreaterThanOrEqual(island.minY);
      expect(cam.y).toBeLessThanOrEqual(island.maxY);
      expect(cam.zoom).toBeGreaterThanOrEqual(minZoom(island, s));
      expect(cam.zoom).toBeLessThanOrEqual(MAX_ZOOM);
    }
  });

  test("lets the sea and the rim show around the edge", () => {
    const s = screens[0]!;
    const corner = clampCamera({ x: 1e6, y: 1e6, zoom: 1 }, island, s);
    expect(corner.x).toBe(island.maxX);
    expect(corner.y).toBe(island.maxY);
    expect(view(corner, s).x1).toBeGreaterThan(island.maxX);
  });

  test("a camera already inside is left where it is", () => {
    const cam = { x: 300, y: -120, zoom: 1.2 };
    expect(clampCamera(cam, island, size)).toBe(cam);
  });

  test("one axis out slides along the box on the other", () => {
    const cam = clampCamera({ x: 1e6, y: 200, zoom: 1 }, island, size);
    expect(cam).toEqual({ x: island.maxX, y: 200, zoom: 1 });
  });
});

describe("the gate stays in reach", () => {
  test("panning fully down at any zoom and screen brings the gate and its sign whole into view", () => {
    const random = seeded(11);
    for (let i = 0; i < 1000; i++) {
      const s = { width: 320 + random() * 2400, height: 240 + random() * 1400 };
      const zoom = minZoom(island, s) + random() * (MAX_ZOOM - minZoom(island, s));
      const down = clampCamera({ x: 0, y: 1e6, zoom }, island, s);
      expect(view(down, s).y1).toBeGreaterThan(gate[1] + 90 / zoom);
    }
  });

  test("a flight's destination is already inside the clamp, so settling it moves nothing", () => {
    const to = clampCamera({ x: gate[0], y: gate[1], zoom: 1.4 }, island, size);
    expect(clampCamera(to, island, size)).toBe(to);
  });
});

describe("the opening framing", () => {
  test("opens at the prototype's scale, centred where asked", () => {
    expect(openingCamera([40, -20], island, size)).toEqual({ x: 40, y: -20, zoom: OPENING_ZOOM });
  });

  test("opens at that scale on every island size and screen", () => {
    for (const radius of radii) {
      for (const s of screens) {
        expect(openingCamera([60, -10], islandBounds(radius), s).zoom).toBe(OPENING_ZOOM);
      }
    }
  });
});

describe("framed", () => {
  test("the point lands in the middle of the view the panel and the terminal leave uncovered", () => {
    const size = { width: 1440, height: 800 };
    const cover = { right: 392, bottom: 336 };
    for (const zoom of [0.5, 1, 2]) {
      const [x, y] = framed([100, 50], zoom, cover);
      const [sx, sy] = toScreen({ x, y, zoom }, [100, 50], size);
      expect(sx).toBeCloseTo((size.width - cover.right) / 2);
      expect(sy).toBeCloseTo((size.height - cover.bottom) / 2);
    }
  });

  test("with nothing open the point is centred", () => {
    expect(framed([100, 50], 1.3, { right: 0, bottom: 0 })).toEqual([100, 50]);
  });
});
