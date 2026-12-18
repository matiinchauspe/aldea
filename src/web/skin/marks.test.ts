import { describe, expect, test } from "bun:test";
import { contrast } from "./contrast";
import { hslHex, workshopColor } from "./colors";
import { MARK_CREAM, MARK_DARK, markScale } from "./marks";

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
