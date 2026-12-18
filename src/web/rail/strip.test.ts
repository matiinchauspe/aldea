import { describe, expect, test } from "bun:test";
import type { Apprentice } from "../../model/village";
import { stripOf } from "./strip";

const agent = (id: string, ticket?: string) => ({ id, ticket, project: "p", place: "workshop" }) as Apprentice;
const words = { since: (time: string) => `since ${time}` };

describe("stripOf", () => {
  test("each agent shows its name and the dot of its state", () => {
    const states = { a: "waiting", b: "working", c: "ended" } as const;
    const strip = stripOf([agent("a", "DZS-4"), agent("b", "DZS-5"), agent("c", "DZS-6")], (a) => states[a.id as "a"], words);
    expect(strip).toEqual([
      { id: "a", name: "DZS-4", dot: "waiting" },
      { id: "b", name: "DZS-5", dot: "working" },
      { id: "c", name: "DZS-6", dot: "idle" },
    ]);
  });

  test("a workshop with no agents has an empty strip", () => {
    expect(stripOf([], () => "working", words)).toEqual([]);
  });
});
