import { describe, expect, test } from "bun:test";
import type { Tier, Workshop } from "../../model/village";
import { LEVEL_UP_MS, levelUps, tiersOf } from "./levelup";

const shop = (project: string, tier: Tier, inForge = false) => ({ project, tier, inForge }) as Workshop;

describe("level-up beats", () => {
  test("a workshop that grows a tier starts a beat; one that holds or shrinks does not", () => {
    const before = tiersOf([shop("a", "cabin"), shop("b", "house"), shop("c", "hall")]);
    const beats = levelUps(before, [shop("a", "house"), shop("b", "house"), shop("c", "house")], new Map(), 1000);
    expect([...beats]).toEqual([["a", 1000]]);
  });

  test("the first village plays no beat, since nothing was seen growing", () => {
    expect(levelUps(undefined, [shop("a", "hall")], new Map(), 0).size).toBe(0);
  });

  test("a new workshop plays no beat, and a Forge member never does", () => {
    const before = tiersOf([shop("f", "cabin", true)]);
    expect(levelUps(before, [shop("f", "hall", true), shop("new", "hall")], new Map(), 0).size).toBe(0);
  });

  test("a running beat lasts its full length across later villages, then ends", () => {
    const tiers = tiersOf([shop("a", "house")]);
    const running = new Map([["a", 0]]);
    expect(levelUps(tiers, [shop("a", "house")], running, LEVEL_UP_MS - 1).get("a")).toBe(0);
    expect(levelUps(tiers, [shop("a", "house")], running, LEVEL_UP_MS).has("a")).toBe(false);
  });
});
