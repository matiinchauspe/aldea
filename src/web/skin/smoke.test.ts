import { describe, expect, test } from "bun:test";
import { drawSmoke } from "./smoke";

function radii(now: number, seed: number) {
  const out: number[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, key) {
      if (key === "arc") return (_x: number, _y: number, r: number) => void out.push(r);
      if (typeof key === "string" && key in target) return target[key];
      return () => {};
    },
    set(target, key, value) {
      target[key as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  drawSmoke(ctx, [0, 0], now, seed, 8, false, 0.5, 1);
  return out;
}

describe("smoke puffs", () => {
  test("a chimney west of the centre at the frozen time of reduced motion draws no negative puff", () => {
    const drawn = radii(0, -6.3);
    expect(drawn.length).toBeGreaterThan(0);
    for (const r of drawn) expect(r).toBeGreaterThanOrEqual(0);
  });

  test("the same seed a whole number of cycles apart draws the same plume", () => {
    const west = radii(0, -6.3);
    radii(0, 0.7).forEach((r, i) => expect(west[i]).toBeCloseTo(r, 6));
  });
});
