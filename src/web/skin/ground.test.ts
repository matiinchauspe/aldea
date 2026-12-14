import { describe, expect, test } from "bun:test";
import { GROUND_PIXELS, GroundBake, groundFrame } from "./ground";

function fakeSurface() {
  const listeners = new Map<string, (event: { preventDefault(): void }) => void>();
  const assignments: string[] = [];
  let lost = false;
  const ctx = {
    setTransform() {},
    clearRect() {},
    isContextLost: () => lost,
  };
  let width = 0;
  let height = 0;
  const surface = {
    get width() {
      return width;
    },
    set width(v: number) {
      width = v;
      assignments.push("width");
    },
    get height() {
      return height;
    },
    set height(v: number) {
      height = v;
      assignments.push("height");
    },
    getContext: () => ctx as unknown as CanvasRenderingContext2D,
    addEventListener: (name: string, fn: (event: { preventDefault(): void }) => void) => void listeners.set(name, fn),
  };
  return {
    surface: surface as unknown as HTMLCanvasElement,
    assignments,
    fire: (name: string) => listeners.get(name)?.({ preventDefault() {} }),
    lose: (value: boolean) => void (lost = value),
  };
}

describe("ground bake", () => {
  test("sixty layout changes allocate one canvas, sized once", () => {
    const fake = fakeSurface();
    let created = 0;
    const bake = new GroundBake(() => (created++, fake.surface));
    let paints = 0;
    for (let projects = 1; projects <= 60; projects++) bake.ensure(`layout-${projects}`, () => paints++);
    expect(created).toBe(1);
    expect(paints).toBe(60);
    expect(fake.assignments).toEqual(["width", "height"]);
    expect([fake.surface.width, fake.surface.height]).toEqual([GROUND_PIXELS.width, GROUND_PIXELS.height]);
  });

  test("an unchanged layout is not repainted", () => {
    const bake = new GroundBake(() => fakeSurface().surface);
    let paints = 0;
    bake.ensure("same", () => paints++);
    bake.ensure("same", () => paints++);
    expect(paints).toBe(1);
  });

  test("it repaints in place once the context is restored", () => {
    const fake = fakeSurface();
    let created = 0;
    const bake = new GroundBake(() => (created++, fake.surface));
    let paints = 0;
    bake.ensure("layout", () => paints++);
    fake.fire("contextlost");
    fake.fire("contextrestored");
    expect(bake.ensure("layout", () => paints++)).toBe(fake.surface);
    expect(paints).toBe(2);
    expect(created).toBe(1);
  });

  test("while the context is lost it hands back nothing so the caller can fall back", () => {
    const fake = fakeSurface();
    const bake = new GroundBake(() => fake.surface);
    bake.ensure("layout", () => {});
    fake.lose(true);
    expect(bake.ensure("layout-2", () => {})).toBeUndefined();
  });
});

describe("groundFrame", () => {
  test("the fixed canvas always covers the island, whatever its size", () => {
    for (const half of [900, 2000, 8000]) {
      const bounds = { minX: -half, maxX: half, minY: -half / 2, maxY: half / 2 + 34 };
      const frame = groundFrame(bounds);
      expect(frame.x).toBeLessThanOrEqual(bounds.minX + 1e-6);
      expect(frame.x + frame.width).toBeGreaterThanOrEqual(bounds.maxX - 1e-6);
      expect(frame.y).toBeLessThanOrEqual(bounds.minY + 1e-6);
      expect(frame.y + frame.height).toBeGreaterThanOrEqual(bounds.maxY - 1e-6);
      expect(frame.width * frame.scale).toBeCloseTo(GROUND_PIXELS.width);
    }
  });
});
