import { describe, expect, test } from "bun:test";
import { parseBoard } from "../../model/board";
import { buildVillage, NO_SOURCES, type Village } from "../../model/village";
import { layoutKey } from "./layoutKey";
import { groundFeatures, postsOf, roadsOf, signpostsOf } from "./roads";
import { routeOf } from "./sites";
import { treesOf } from "./terrain";

const village = (): Village =>
  buildVillage(parseBoard({ sessions: Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, project: `proj-${i}` })) })!, NO_SOURCES);

const working = (v: Village, site: string): Village => ({
  ...v,
  apprentices: v.apprentices.map((a, i) => (i === 0 ? { ...a, work: { activity: "read", site, n: 0 } } : a)),
});

describe("the layout key", () => {
  test("a fresh village with the same layout has the same key, and reuses the trees, roads and routes", () => {
    const v = village();
    const again = { ...v, workshops: v.workshops.map((w) => ({ ...w })), apprentices: [...v.apprentices] };
    expect(layoutKey(again)).toBe(layoutKey(v));
    expect(treesOf(again)).toBe(treesOf(v));
    expect(roadsOf(again)).toBe(roadsOf(v));
    expect(routeOf(again)).toBe(routeOf(v));
    expect(postsOf(again)).toBe(postsOf(v));
    expect(signpostsOf(again)).toBe(signpostsOf(v));
    expect(groundFeatures(again)).toBe(groundFeatures(v));
  });

  test("an extra site coming into use changes the key and re-plants the trees; a fixed site does not", () => {
    const v = village();
    const before = treesOf(v);
    const withExtra = working(v, "extra.forest.0");
    expect(layoutKey(withExtra)).not.toBe(layoutKey(v));
    expect(treesOf(withExtra)).not.toBe(before);
    expect(roadsOf(withExtra)).not.toBe(roadsOf(v));
    expect(layoutKey(working(v, "forest.0"))).toBe(layoutKey(v));
  });

  test("a moved workshop changes the key", () => {
    const v = village();
    const moved = { ...v, workshops: v.workshops.map((w, i) => (i === 0 ? { ...w, plot: { ...w.plot, x: w.plot.x + 1 } } : w)) };
    expect(layoutKey(moved)).not.toBe(layoutKey(v));
  });
});
