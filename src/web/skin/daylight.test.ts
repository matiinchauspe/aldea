import { describe, expect, test } from "bun:test";
import { hourOf, lanternsLit, skyAt } from "./daylight";

describe("daylight", () => {
  test("noon is plain daylight and midnight is full night", () => {
    expect(skyAt(12)).toEqual({ tint: "#ffffff", night: 0 });
    expect(skyAt(0).night).toBe(1);
    expect(skyAt(23.5).night).toBe(1);
  });

  test("dusk darkens between the golden hour and night", () => {
    const evening = [17, 18, 19, 20, 21].map((h) => skyAt(h).night);
    expect(evening).toEqual([...evening].sort((a, b) => a - b));
    expect(evening[0]).toBeLessThan(0.05);
    expect(evening.at(-1)).toBe(1);
  });

  test("the lanterns are lit at night and dark at noon", () => {
    expect(lanternsLit(skyAt(22.5))).toBe(true);
    expect(lanternsLit(skyAt(11))).toBe(false);
  });

  test("the hour follows the real clock", () => {
    expect(hourOf(new Date(2026, 11, 14, 22, 30, 0))).toBeCloseTo(22.5);
  });
});
