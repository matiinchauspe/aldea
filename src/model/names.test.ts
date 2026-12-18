import { describe, expect, test } from "bun:test";
import { NAMES, nameFor } from "./names";

describe("the pool of names", () => {
  test("holds about a hundred, none sharing its first two letters", () => {
    expect(NAMES.length).toBe(100);
    expect(new Set(NAMES.map((n) => n.slice(0, 2).toLowerCase())).size).toBe(NAMES.length);
  });

  test("an id always gets the same name, and ids spread over the pool", () => {
    expect(nameFor("3f2a9c1e-77b0")).toBe(nameFor("3f2a9c1e-77b0"));
    const used = new Set(Array.from({ length: 2000 }, (_, i) => nameFor(`session-${i}`)));
    expect(used.size).toBeGreaterThan(90);
  });
});
