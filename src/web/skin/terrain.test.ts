import { describe, expect, test } from "bun:test";
import { parseBoard } from "../../model/board";
import { buildVillage, NO_SOURCES, type Village } from "../../model/village";
import type { Pt } from "./iso";
import { islandRadius, keepClear } from "./layout";
import { sceneryPlan } from "./props";
import { groundFeatures } from "./roads";
import { forestPlan } from "./terrain";

const village = (n: number): Village =>
  buildVillage(parseBoard({ sessions: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, project: `proj-${String(i).padStart(2, "0")}` })) })!, NO_SOURCES);

function gap(x: number, y: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / len));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
}

describe("the forest", () => {
  for (const n of [12, 40]) {
    test(`grows thick on inland ground far from the village of ${n}, past an open meadow, with every field beside a road and no tree on one`, () => {
      const v = village(n);
      const R = islandRadius(v);
      const { roads, sites } = groundFeatures(v);
      const fields = sceneryPlan(R, keepClear(v), roads, sites, v.workshops.length).filter((s) => s.kind === "field");
      const trees = forestPlan(R, v, fields);
      const boxes = keepClear(v);
      const reach = (x: number, y: number) =>
        Math.min(
          ...roads.map(([a, b]) => gap(x, y, a, b)),
          ...sites.map((s) => Math.hypot(s[0] - x, s[1] - y)),
          ...boxes.map((b) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.y0 - y, 0, y - b.y1))),
          ...fields.map((f) => Math.hypot(f.x - x, f.y - y) - 1.6),
        );
      expect(fields).toHaveLength(Math.min(8, 2 + Math.floor(n / 3)));
      for (const f of fields) expect(Math.min(...roads.map(([a, b]) => gap(f.x, f.y, a, b)))).toBeLessThan(11);
      for (const f of fields) for (const t of trees) expect(Math.hypot(t.x - f.x, t.y - f.y)).toBeGreaterThan(2);
      const inland = (x: number, y: number) => Math.max(Math.abs(x), Math.abs(y)) < R - 9;
      let far = 0;
      for (let x = -R + 1.5; x < R - 1.5; x += 1) for (let y = -R + 1.5; y < R - 1.5; y += 1) if (inland(x, y) && reach(x, y) > 8) far++;
      const farTrees = trees.filter((t) => inland(t.x, t.y) && reach(t.x, t.y) > 8).length;
      expect(far).toBeGreaterThan(30);
      expect(farTrees / far).toBeGreaterThan(0.2);
      let meadow = 0;
      for (let x = -R + 1.5; x < R - 1.5; x += 1) for (let y = -R + 1.5; y < R - 1.5; y += 1) if (reach(x, y) < 5.5) meadow++;
      const meadowTrees = trees.filter((t) => reach(t.x, t.y) < 5.5).length;
      expect(meadowTrees / meadow).toBeLessThan(0.05);
    });
  }
});
