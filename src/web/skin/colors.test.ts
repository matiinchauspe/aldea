import { describe, expect, test } from "bun:test";
import { hslHex, roofColor } from "./colors";

const hslOf = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  const h = max === min ? 0 : max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  return { h: h * 60, s: s * 100, l: l * 100 };
};

describe("roofColor", () => {
  const projects = ["#e040fb", "#9ccc3a", "#22c3d6", "#ac3939", hslHex(210, 38, 36)];

  test("mutes every project colour to an earthy tile", () => {
    for (const color of projects) {
      const roof = hslOf(roofColor(color));
      expect(roof.s).toBeLessThanOrEqual(32);
      expect(roof.l).toBeGreaterThan(24);
      expect(roof.l).toBeLessThan(34);
    }
  });

  test("warms every hue into the prototype's earthy browns", () => {
    for (let h = 0; h < 360; h += 15) {
      const roof = hslOf(roofColor(hslHex(h, 38, 36)));
      expect(roof.h >= 350 || roof.h <= 50).toBe(true);
      expect(roof.s).toBeGreaterThan(20);
    }
  });

  test("still tells two projects apart", () => {
    const [magenta, lime] = [roofColor("#e040fb"), roofColor("#9ccc3a")];
    expect(magenta).not.toBe(lime);
    expect(Math.abs(hslOf(magenta).h - hslOf(lime).h)).toBeGreaterThan(20);
  });
});
