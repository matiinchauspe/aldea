import { describe, expect, test } from "bun:test";
import { wheelLines } from "./wheel";

describe("wheelLines", () => {
  test("pixels are divided by the cell height, lines pass through, pages are screens", () => {
    expect(wheelLines({ deltaY: -100, deltaMode: 0 }, 20, 30)).toBe(-5);
    expect(wheelLines({ deltaY: 3, deltaMode: 1 }, 20, 30)).toBe(3);
    expect(wheelLines({ deltaY: -1, deltaMode: 2 }, 20, 30)).toBe(-30);
  });
});
