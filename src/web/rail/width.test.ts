import { describe, expect, test } from "bun:test";
import { clampRail, loadRailWidth, RAIL_MIN, RAIL_STORAGE_KEY, railMax, saveRailWidth } from "./width";

describe("clampRail", () => {
  test("a width inside the bounds is kept", () => {
    expect(clampRail(500, 1512)).toBe(500);
  });

  test("a rail never gets narrower than its minimum", () => {
    expect(clampRail(100, 1512)).toBe(RAIL_MIN);
  });

  test("the map keeps its share however wide the rail is dragged", () => {
    expect(clampRail(5000, 1280)).toBe(1280 - 360);
  });

  test("a window too narrow for both still gets the minimum rail", () => {
    expect(clampRail(500, 600)).toBe(RAIL_MIN);
  });

  test("the grip's maximum is the widest width the clamp allows", () => {
    expect(railMax(1280)).toBe(clampRail(5000, 1280));
    expect(railMax(600)).toBe(RAIL_MIN);
  });
});

describe("the remembered width", () => {
  const memory = () => {
    const kept = new Map<string, string>();
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  };

  test("what was saved comes back after a reload", () => {
    const storage = memory();
    saveRailWidth(storage, 480);
    expect(loadRailWidth(storage)).toBe(480);
  });

  test("nothing saved, or something that is not a width, reads as no choice", () => {
    const storage = memory();
    expect(loadRailWidth(storage)).toBeUndefined();
    storage.setItem(RAIL_STORAGE_KEY, "wide");
    expect(loadRailWidth(storage)).toBeUndefined();
    storage.setItem(RAIL_STORAGE_KEY, "0");
    expect(loadRailWidth(storage)).toBeUndefined();
  });

  test("blocked storage never throws", () => {
    const blocked = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(loadRailWidth(blocked)).toBeUndefined();
    expect(() => saveRailWidth(blocked, 400)).not.toThrow();
  });
});
