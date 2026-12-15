import { describe, expect, test } from "bun:test";
import { buildVillage } from "../../model/village";
import { board } from "../../model/fixtures";
import type { Pt } from "./iso";
import { footprintOf, islandRadius, keepClear } from "./layout";
import { sceneryPlan, yardProps } from "./props";
import { roadsOf } from "./roads";
import { MARKET, overflowFor, pocketsFor } from "../../model/pockets";

const sheet = new Map([
  ["yunque", { forge: true }],
  ["fragua", { forge: true }],
  ["reservee", { forge: false, building: "house" }],
]);
const village = buildVillage(board, { sheet, slots: {}, commits: {}, outside: new Set() });
const radius = islandRadius(village);
const network = roadsOf(village);
const roads: [Pt, Pt][] = [...network.footpaths, ...network.trails].map(([a, b]) => [[a.x, a.y], [b.x, b.y]]);
for (const line of [network.avenue, ...network.lanes]) {
  for (let i = 1; i < line.length; i++) roads.push([[line[i - 1]!.x, line[i - 1]!.y], [line[i]!.x, line[i]!.y]]);
}
const sites: Pt[] = [...pocketsFor(village.rings), overflowFor("grove", village.rings), overflowFor("outcrop", village.rings), overflowFor("pond", village.rings)].map((p) => [p.at.x, p.at.y]);
sites.push([MARKET.x, MARKET.y]);
const plan = () => sceneryPlan(radius, keepClear(village), roads, sites, village.workshops.length);

describe("the ground's scenery", () => {
  test("is the same on every call, so a reload keeps every field and pond where it was", () => {
    expect(plan()).toEqual(plan());
  });

  test("holds every kind of dressing", () => {
    const kinds = new Set(plan().map((s) => s.kind));
    for (const kind of ["field", "stump", "boulder", "bush"]) expect(kinds.has(kind as never)).toBe(true);
  });

  test("never lands in a plot, the Square, the Forge's yard or the Outskirts", () => {
    for (const item of plan()) {
      for (const b of keepClear(village)) {
        const inside = item.x > b.x0 && item.x < b.x1 && item.y > b.y0 && item.y < b.y1;
        expect(inside).toBe(false);
      }
    }
  });

  test("stays off every road and every resource pocket", () => {
    for (const item of plan()) {
      for (const [a, b] of roads) {
        const t = Math.max(0, Math.min(1, ((item.x - a[0]) * (b[0] - a[0]) + (item.y - a[1]) * (b[1] - a[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) ** 2 || 1)));
        expect(Math.hypot(item.x - a[0] - t * (b[0] - a[0]), item.y - a[1] - t * (b[1] - a[1]))).toBeGreaterThan(1);
      }
      for (const site of sites) expect(Math.hypot(item.x - site[0], item.y - site[1])).toBeGreaterThan(4);
    }
  });

  test("stays inside the island", () => {
    for (const item of plan()) expect(Math.max(Math.abs(item.x), Math.abs(item.y))).toBeLessThan(radius);
  });
});

describe("what a workshop keeps around it", () => {
  const base = { project: "reservee", name: "reservee", plot: { x: 12, y: 4 }, inForge: false, building: "house" } as const;

  test("a Hall keeps more than a Cabin", () => {
    expect(yardProps({ ...base, tier: "hall" }).length).toBeGreaterThan(yardProps({ ...base, tier: "cabin" }).length);
    expect(yardProps({ ...base, tier: "house" }).length).toBeGreaterThan(yardProps({ ...base, tier: "cabin" }).length);
  });

  test("only a Hall is hedged along its west wall and fenced in a picket corner behind its east side", () => {
    const hedged = (tier: "cabin" | "house" | "hall") => {
      const w = { ...base, tier };
      const f = footprintOf(w);
      const feet = yardProps(w).flatMap((p) => (p.foot ? [p.foot] : []));
      const hedge = feet.some((t) => t.x1 <= f.x && t.x1 > f.x - 0.5 && t.y1 - t.y0 >= f.d * 0.8);
      const picket = feet.some((t) => t.x1 > f.x + f.w + 2.5 && t.y0 < f.y && t.y1 - t.y0 >= 1.5);
      return { hedge, picket };
    };
    expect(hedged("hall")).toEqual({ hedge: true, picket: true });
    expect(hedged("house")).toEqual({ hedge: false, picket: false });
    expect(hedged("cabin")).toEqual({ hedge: false, picket: false });
  });

  test("a Cabin still has its woodpile and crates", () => {
    expect(yardProps({ ...base, tier: "cabin" }).length).toBeGreaterThanOrEqual(2);
  });
});
