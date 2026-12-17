import { describe, expect, test } from "bun:test";
import { lookOf, phaseOf } from "./look";

const ids = (n: number, prefix = "s") => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const signature = (id: string) => {
  const l = lookOf(id);
  return [l.skin, l.beard.c, l.style, l.len.toFixed(3), l.head, l.headTone.c, l.hairStyle, l.pit, l.shirt.c, l.jerkin.c, l.pants.c, l.height.toFixed(3)].join("|");
};

describe("a dwarf's look", () => {
  test("the same session always gives the same dwarf", () => {
    expect(signature("sess-1")).toBe(signature("sess-1"));
    expect(phaseOf("sess-1")).toBe(phaseOf("sess-1"));
  });

  test("every dwarf has a beard", () => {
    for (const id of ids(200)) {
      expect(lookOf(id).style).toBeDefined();
      expect(lookOf(id).len).toBeGreaterThan(0);
    }
  });

  test("a dozen sessions of one workshop give at least ten beard and head pairings", () => {
    const pairs = ids(12, "workshop-session-").map((id) => `${lookOf(id).style}|${lookOf(id).head}`);
    expect(new Set(pairs).size).toBeGreaterThanOrEqual(10);
  });

  test("ids that share a prefix do not share a beard", () => {
    expect(new Set(ids(24, "a").map((id) => lookOf(id).style)).size).toBeGreaterThan(3);
  });

  test("roughly three in ten are elders, with grey or white beards and long ones", () => {
    const all = ids(2000).map(lookOf);
    const elders = all.filter((l) => l.elder);
    expect(elders.length / all.length).toBeGreaterThan(0.25);
    expect(elders.length / all.length).toBeLessThan(0.35);
    for (const l of elders) expect(["flow", "braid", "fork"]).toContain(l.style);
  });

  test("a bald head carries no hair under it", () => {
    for (const l of ids(300).map(lookOf)) if (l.head === "bald") expect(l.hairStyle).toBe(0);
  });

  test("most dwarves own mining headgear, and not all", () => {
    const pits = ids(400).map((id) => lookOf(id).pit);
    const worn = pits.filter(Boolean).length / pits.length;
    expect(worn).toBeGreaterThan(0.6);
    expect(worn).toBeLessThan(0.9);
    expect(new Set(pits.filter(Boolean)).size).toBe(3);
  });

  test("heights vary within a narrow band around 1", () => {
    for (const id of ids(50)) {
      expect(lookOf(id).height).toBeGreaterThanOrEqual(0.94);
      expect(lookOf(id).height).toBeLessThan(1.06);
    }
  });

  test("a gesture phase falls in [0, 1)", () => {
    for (const id of ["a", "b", "c"]) expect(phaseOf(id)).toBeGreaterThanOrEqual(0);
    for (const id of ["a", "b", "c"]) expect(phaseOf(id)).toBeLessThan(1);
  });
});
