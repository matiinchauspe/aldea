import { describe, expect, test } from "bun:test";
import { edgeArrows, type Insets } from "./edge";

const size = { width: 1000, height: 600 };
const none: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

describe("edge arrows", () => {
  test("a target on screen gets none", () => {
    expect(edgeArrows([{ id: "a", at: [500, 300] }, { id: "b", at: [0, 600] }], size, none)).toEqual([]);
  });

  test("a target off the right edge points right from the right border", () => {
    const [arrow] = edgeArrows([{ id: "a", at: [2500, 300] }], size, none);
    expect(arrow!.x).toBeCloseTo(1000);
    expect(arrow!.y).toBeCloseTo(300);
    expect(arrow!.angle).toBeCloseTo(0);
  });

  test("a diagonal target lands on the border along the line to it", () => {
    const [arrow] = edgeArrows([{ id: "a", at: [-500, -300] }], size, none);
    expect(arrow!.x).toBeCloseTo(0);
    expect(arrow!.y).toBeCloseTo(0);
    expect(arrow!.angle).toBeCloseTo(Math.atan2(-600, -1000));
  });

  test("the arrow stays inside the insets, clear of the chrome", () => {
    const insets: Insets = { top: 80, right: 30, bottom: 60, left: 30 };
    for (const at of [[-900, -900], [1900, -50], [500, 1500], [-40, 300]] as const) {
      const [arrow] = edgeArrows([{ id: "a", at: [...at] }], size, insets);
      expect(arrow!.x).toBeGreaterThanOrEqual(insets.left - 1e-6);
      expect(arrow!.x).toBeLessThanOrEqual(size.width - insets.right + 1e-6);
      expect(arrow!.y).toBeGreaterThanOrEqual(insets.top - 1e-6);
      expect(arrow!.y).toBeLessThanOrEqual(size.height - insets.bottom + 1e-6);
    }
  });
});
