import { describe, expect, test } from "bun:test";
import { lookOf, phaseOf } from "./look";

const signature = (id: string) => {
  const l = lookOf(id);
  return [l.skin, l.hair, l.hairStyle, l.beard, l.hat, l.hatKind, l.hatColor, l.shirt, l.pants, l.boot, l.height.toFixed(3)].join("|");
};

describe("an apprentice's look", () => {
  test("the same session always looks the same", () => {
    expect(signature("sess-1")).toBe(signature("sess-1"));
    expect(phaseOf("sess-1")).toBe(phaseOf("sess-1"));
  });

  test("a dozen sessions of one workshop are told apart", () => {
    const ids = Array.from({ length: 12 }, (_, i) => `workshop-session-${i}`);
    expect(new Set(ids.map(signature)).size).toBeGreaterThanOrEqual(10);
  });

  test("ids that share a prefix do not share a hat", () => {
    const hats = new Set(Array.from({ length: 24 }, (_, i) => `a${i}`).map((id) => `${lookOf(id).hat}${lookOf(id).hatKind}`));
    expect(hats.size).toBeGreaterThan(2);
  });

  test("heights vary within a narrow band around 1", () => {
    for (const id of ["a", "b", "c", "d", "e"]) expect(lookOf(id).height).toBeGreaterThanOrEqual(0.95);
    for (const id of ["a", "b", "c", "d", "e"]) expect(lookOf(id).height).toBeLessThan(1.05);
  });

  test("a gesture phase falls in [0, 1)", () => {
    for (const id of ["a", "b", "c"]) expect(phaseOf(id)).toBeGreaterThanOrEqual(0);
    for (const id of ["a", "b", "c"]) expect(phaseOf(id)).toBeLessThan(1);
  });
});
