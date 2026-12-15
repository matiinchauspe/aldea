import { describe, expect, test } from "bun:test";
import { cardFill, screenFill, screenGlow, screenOf } from "./desks";

describe("desk screens", () => {
  test("follow the occupant's state, a stalled or ended session reading idle and a free desk off", () => {
    expect(screenOf("working")).toBe("working");
    expect(screenOf("waiting")).toBe("waiting");
    expect(screenOf("stalled")).toBe("idle");
    expect(screenOf("ended")).toBe("idle");
    expect(screenOf(undefined)).toBe("off");
  });

  test("waiting blinks between two oranges and working flickers between two blues", () => {
    const over = (screen: "working" | "waiting") => new Set(Array.from({ length: 60 }, (_, i) => screenFill(screen, i / 60, 0)));
    expect(over("waiting")).toEqual(new Set(["#ffb347", "#ff8a3d"]));
    expect(over("working")).toEqual(new Set(["#86d6ff", "#a8e4ff"]));
  });

  test("idle holds a dim blue-grey and a free desk stays dark", () => {
    expect(new Set([0, 0.3, 0.7].map((t) => screenFill("idle", t, 0)))).toEqual(new Set(["#6a7da8"]));
    expect(screenFill("off", 0.3, 0)).toBe("#1e2a33");
  });

  test("an occupied screen glows orange when waiting, blue otherwise, and a free one not at all", () => {
    expect(screenGlow("waiting")).toBe("255,150,60");
    expect(screenGlow("working")).toBe("120,200,255");
    expect(screenGlow("idle")).toBe("120,200,255");
    expect(screenGlow("off")).toBeUndefined();
  });

  test("an AFK card is green and a HITL card amber", () => {
    expect(cardFill(true)).toBe("#d4efd9");
    expect(cardFill(false)).toBe("#ffe0a8");
  });
});
