import { describe, expect, test } from "bun:test";
import { contrast } from "./contrast";
import { hslHex, workshopColor } from "./colors";
import type { Pt } from "./iso";
import { hidersOf, MARK_CREAM, MARK_DARK, markScale, type Mark, type Occluder } from "./marks";

describe("marks", () => {
  test("keep the world's size up close and stop shrinking when zoomed out", () => {
    expect(markScale(2)).toBe(2);
    expect(markScale(0.4)).toBe(markScale(0.12));
    expect(markScale(0.4)).toBeGreaterThan(0.4);
  });

  test("any fill, a derived or a configured one, stands out from one of the two ring inks by 3:1", () => {
    const names = Array.from({ length: 60 }, (_, i) => workshopColor(`project-${i}`));
    const lights = Array.from({ length: 12 }, (_, i) => hslHex(i * 30, 70, 85));
    for (const fill of [...names, ...lights, "#808080", "#ffffff", "#000000", "#3366cc"]) {
      expect(Math.max(contrast(fill, MARK_DARK), contrast(fill, MARK_CREAM))).toBeGreaterThanOrEqual(3);
    }
  });

  test("the two ring inks stand out from each other", () => {
    expect(contrast(MARK_DARK, MARK_CREAM)).toBeGreaterThanOrEqual(7);
  });
});

describe("what stands in front of a mark", () => {
  const square = (x: number, y: number, r: number): Pt[] => [[x - r, y - r], [x + r, y - r], [x + r, y + r], [x - r, y + r]];
  const flag: Mark = { kind: "flag", at: [100, 100], color: "#336699", depth: 5, alpha: 1 };

  test("a building or agent nearer the viewer, across the flag, hides it", () => {
    const front: Occluder = { depth: 6, shapes: [square(110, 85, 20)] };
    expect(hidersOf(flag, 1, [front])).toEqual(front.shapes);
  });

  test("one behind the flag, or its own building at the same depth, hides nothing", () => {
    expect(hidersOf(flag, 1, [{ depth: 4, shapes: [square(110, 85, 20)] }, { depth: 5, shapes: [square(110, 85, 20)] }])).toEqual([]);
  });

  test("one in front but clear of the flag on screen hides nothing", () => {
    expect(hidersOf(flag, 1, [{ depth: 9, shapes: [square(400, 400, 20)] }])).toEqual([]);
  });

  test("the flag's reach grows with its scale", () => {
    const right = { depth: 6, shapes: [square(150, 85, 5)] };
    expect(hidersOf(flag, 1, [right])).toEqual([]);
    expect(hidersOf(flag, 2.4, [right])).toEqual(right.shapes);
  });
});
