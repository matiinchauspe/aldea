import { describe, expect, test } from "bun:test";
import type { Apprentice, Workshop } from "../../model/village";
import { SPOTS, type Resource } from "../../model/pockets";
import { BADGE_AT, CLUSTER_BELOW, clusterPlates, placeOf, type PlaceNames, type PlateSpot } from "./clusters";

const spot = (id: string, place: string, over: Partial<PlateSpot> = {}): PlateSpot => ({ id, place, label: place, waiting: false, x: 0, y: 0, color: "#111", ...over });

describe("nameplate clusters", () => {
  test("at or above the threshold every plate stands alone", () => {
    const spots = [spot("a", "grove"), spot("b", "grove")];
    expect(clusterPlates(spots, CLUSTER_BELOW).every((c) => c.kind === "single")).toBe(true);
  });

  test("below it, a crowd in one place becomes one labelled badge at the centroid", () => {
    const spots = [spot("a", "lake", { label: "Lake", x: 0, y: 10 }), spot("b", "lake", { label: "Lake", x: 10, y: 20 }), spot("c", "lake", { label: "Lake", x: 20, y: 30 }), spot("d", "lake", { label: "Lake", x: 30, y: 40 })];
    const [only] = clusterPlates(spots, 0.5);
    expect(only).toMatchObject({ kind: "cluster", place: "lake", label: "Lake · 4", count: 4, x: 15, y: 25, ids: ["a", "b", "c", "d"] });
  });

  test("a place with one apprentice keeps its own plate", () => {
    expect(clusterPlates([spot("a", "grove"), spot("b", "lake")], 0.4).map((c) => c.kind)).toEqual(["single", "single"]);
  });

  test("a waiting apprentice never joins a crowd, and does not count in it", () => {
    const spots = [spot("a", "lake"), spot("b", "lake"), spot("w", "lake", { waiting: true })];
    const out = clusterPlates(spots, 0.4);
    expect(out.find((c) => c.kind === "cluster")).toMatchObject({ count: 2, ids: ["a", "b"] });
    expect(out.filter((c) => c.kind === "single").map((c) => (c.kind === "single" ? c.spot.id : ""))).toEqual(["w"]);
  });

  test("the badge shows each workshop colour once", () => {
    const spots = [spot("a", "road", { color: "#a" }), spot("b", "road", { color: "#a" }), spot("c", "road", { color: "#b" })];
    expect(clusterPlates(spots, 0.4)[0]).toMatchObject({ colors: ["#a", "#b"] });
  });
});

describe("a site's badge rule", () => {
  const kinds = Object.keys(SPOTS) as Resource[];
  const crowd = (kind: Resource, n: number) => Array.from({ length: n }, (_, i) => spot(`${kind}${i}`, `${kind}.0`, { kind, label: kind }));

  test("every kind of site badges a crowd once more than half its work spots are taken", () => {
    for (const kind of kinds) expect(BADGE_AT[kind]).toBe(Math.floor(SPOTS[kind] / 2) + 1);
  });

  for (const kind of kinds) {
    test(`a ${kind} shows its badge at ${BADGE_AT[kind]} and nothing below`, () => {
      const [shown] = clusterPlates(crowd(kind, BADGE_AT[kind]), 0.4);
      expect(shown).toMatchObject({ kind: "cluster", place: `${kind}.0`, count: BADGE_AT[kind] });
      for (let n = 1; n < BADGE_AT[kind]; n++) expect(clusterPlates(crowd(kind, n), 0.4)).toEqual([{ kind: "quiet", ids: crowd(kind, n).map((s) => s.id) }]);
    });
  }

  test("a crowd under its rule leaves a waiting apprentice its plate", () => {
    const out = clusterPlates([...crowd("lake", 2), spot("w", "lake.0", { kind: "lake", waiting: true })], 0.4);
    expect(out.map((c) => c.kind).sort()).toEqual(["quiet", "single"]);
  });

  test("from the threshold zoom up, a site's small crowd keeps its own plates", () => {
    expect(clusterPlates(crowd("lake", 2), CLUSTER_BELOW).map((c) => c.kind)).toEqual(["single", "single"]);
  });

  test("a yard or a scaffold has no site, so its crowd badges at two as before", () => {
    expect(clusterPlates([spot("a", "yard:p"), spot("b", "yard:p")], 0.4)[0]).toMatchObject({ kind: "cluster", count: 2 });
  });
});

const names: PlaceNames = { square: "Square", forge: "Forge", outskirts: "Outskirts", market: "Market", grove: "Grove", quarry: "Quarry", gold: "Gold mine", lake: "Lake", hunting: "Hunting ground", road: "Road" };
const person = (over: Partial<Apprentice> = {}): Apprentice => ({ id: "a", project: "p", place: "workshop", nameplate: "a", facts: { ended: false, waitingForHuman: false }, ...over });
const shop = (over: Partial<Workshop> = {}): Workshop => ({ project: "p", name: "Pine", plot: { x: 0, y: 0 }, inForge: false, tier: "cabin", ...over });

describe("where an apprentice is, for grouping", () => {
  test("a walker is in the road cell under it, whatever its trip", () => {
    expect(placeOf({ apprentice: person(), at: { x: 15, y: 3 }, walking: true }, names)).toEqual({ key: "road:2,0", label: "Road" });
  });

  test("a worker at a pocket is grouped by the pocket and named for what it gathers", () => {
    const work = { activity: "web" as const, site: "1.2", n: 0 };
    expect(placeOf({ apprentice: person({ work }), at: { x: 1, y: 1 }, walking: false, site: "1.2" }, names)).toEqual({ key: "1.2", label: "Lake" });
  });

  test("at a scaffold the badge carries the workshop name", () => {
    const work = { activity: "edit" as const, site: "scaffold:p", n: 0 };
    expect(placeOf({ apprentice: person({ work }), workshop: shop(), at: { x: 1, y: 1 }, walking: false, site: "scaffold:p" }, names)).toEqual({ key: "scaffold:p", label: "Pine" });
  });

  test("a git worker is named for its gold mine", () => {
    const work = { activity: "git" as const, site: "gold.0", n: 0 };
    expect(placeOf({ apprentice: person({ work }), at: { x: 1, y: 1 }, walking: false, site: "gold.0" }, names)).toEqual({ key: "gold.0", label: "Gold mine", kind: "gold" });
  });

  test("standing apprentices group by yard, the Forge as one, the Square and the Outskirts apart", () => {
    expect(placeOf({ apprentice: person(), workshop: shop(), at: { x: 0, y: 0 }, walking: false }, names)).toEqual({ key: "yard:p", label: "Pine" });
    expect(placeOf({ apprentice: person(), workshop: shop({ inForge: true }), at: { x: 0, y: 0 }, walking: false }, names).label).toBe("Forge");
    expect(placeOf({ apprentice: person({ place: "square" }), at: { x: 0, y: 0 }, walking: false }, names).key).toBe("square");
    expect(placeOf({ apprentice: person({ place: "outskirts" }), at: { x: 0, y: 0 }, walking: false }, names).key).toBe("outskirts");
  });
});
