import { describe, expect, test } from "bun:test";
import { buildVillage, NO_SOURCES } from "../../model/village";
import { footprintOf, FORGE_BODY } from "./layout";
import { ownerOf } from "./owner";

const sheet = new Map([
  ["tool", { forge: true }],
  ["tool2", { forge: true }],
  ["alpha", { forge: false }],
]);
const village = buildVillage(
  {
    sessions: [
      { id: "a", project: "alpha" },
      { id: "t", project: "tool" },
      { id: "t2", project: "tool2" },
      { id: "o", project: "camp" },
    ],
  },
  { ...NO_SOURCES, sheet, outside: new Set(["camp"]) },
);
const apprentice = (id: string) => village.apprentices.find((a) => a.id === id)!;

describe("who owns an apprentice", () => {
  test("a workshop's door is in front of its footprint, which is the yard to light", () => {
    const owner = ownerOf(village, apprentice("a"))!;
    const workshop = village.workshops.find((w) => w.project === "alpha")!;
    const f = footprintOf(workshop);
    expect(owner.door.x).toBe(workshop.plot.x);
    expect(owner.door.y).toBeGreaterThan(f.y + f.d);
    expect(owner.yard).toMatchObject({ x: f.x, y: f.y, w: f.w, d: f.d });
  });

  test("a Forge apprentice points at its own bay's door, and the Forge is the yard", () => {
    const first = ownerOf(village, apprentice("t"))!;
    const second = ownerOf(village, apprentice("t2"))!;
    expect(first.door.x).not.toBe(second.door.x);
    expect(first.door.y).toBeGreaterThan(FORGE_BODY.y + FORGE_BODY.d);
    expect(first.yard).toMatchObject({ x: FORGE_BODY.x, w: FORGE_BODY.w });
  });

  test("an Outskirts apprentice points at the camp", () => {
    expect(ownerOf(village, apprentice("o"))?.door).toEqual(village.outskirts);
  });

  test("a Square apprentice has no owner", () => {
    expect(ownerOf(village, { ...apprentice("a"), project: "nowhere", place: "square" })).toBeUndefined();
  });
});
