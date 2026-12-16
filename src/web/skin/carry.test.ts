import { describe, expect, test } from "bun:test";
import type { Work } from "../../model/gathering";
import { campsOf, dropOf } from "./camps";
import { carryAt, cycleOf, GATHER_MS, LEG_MS, loopOf } from "./carry";
import { buildVillage } from "../../model/village";
import { parseBoard } from "../../model/board";
import type { Sheet } from "../../model/sheet";
import { spotOf } from "../../model/pockets";
import { allPockets } from "./sites";
import { yardProps } from "./props";

const sheet: Sheet = new Map([["alpha", { forge: false, repo: "o/alpha" }], ["beta", { forge: false, repo: "o/beta" }], ["yunque", { forge: true }]]);
const village = buildVillage(parseBoard({ sessions: [{ id: "s0", project: "alpha" }, { id: "s1", project: "beta" }] })!, { sheet, slots: {}, commits: { "o/alpha": 50, "o/beta": 20 }, outside: new Set() });

const workOf = (site: string, n = 0): Work => ({ activity: "run", site, n, at: spotOf(allPockets(village).find((p) => p.id === site)!, n) });

describe("the carry loop", () => {
  const camped = allPockets(village).filter((p) => campsOf(village).has(p.id));

  test("a camped site loops from its work spot to its camp's drop and back", () => {
    expect(camped.length).toBeGreaterThan(2);
    for (const p of camped) {
      for (const n of [0, 1, 4]) {
        const loop = loopOf(village, workOf(p.id, n), undefined)!;
        expect(loop).toBeDefined();
        const camp = campsOf(village).get(p.id)!;
        expect(loop.out.at(-1)).toEqual(dropOf(camp, n));
        expect(loop.back[0]).toEqual(dropOf(camp, n));
        expect(loop.back.at(-1)).toEqual(loop.out[0]);
      }
    }
  });

  test("a workshop's scaffold, a grove and an unknown site have no loop", () => {
    expect(loopOf(village, { activity: "edit", site: "alpha", n: 0 }, undefined)).toBeUndefined();
    const grove = allPockets(village).find((p) => p.kind === "grove")!;
    expect(loopOf(village, workOf(grove.id), undefined)).toBeUndefined();
  });

  test("gather, then two seconds out loaded, a drop, and two seconds back", () => {
    const site = camped[0]!;
    const loop = loopOf(village, workOf(site.id), undefined)!;
    const g = GATHER_MS + (hashOf("a") % 1800);
    expect(carryAt(loop, 0, "a", 0).phase).toBe("gather");
    expect(carryAt(loop, 0, "a", g - 1).phase).toBe("gather");
    const mid = carryAt(loop, 0, "a", g + LEG_MS / 2);
    expect(mid.phase).toBe("out");
    expect(carryAt(loop, 0, "a", g + LEG_MS + 100).phase).toBe("drop");
    expect(carryAt(loop, 0, "a", g + LEG_MS + 100).at).toEqual(loop.out.at(-1)!);
    expect(carryAt(loop, 0, "a", g + LEG_MS + 700).phase).toBe("back");
    expect(carryAt(loop, 0, "a", g + 2 * LEG_MS + 700 + 5).phase).toBe("gather");
    expect(carryAt(loop, 0, "a", cycleOf("a")).phase).toBe("gather");
  });

  test("a leg takes the same two seconds however long the path", () => {
    for (const p of camped) {
      const loop = loopOf(village, workOf(p.id), undefined)!;
      const g = GATHER_MS + (hashOf("b") % 1800);
      expect(carryAt(loop, 0, "b", g).at).toEqual(loop.out[0]!);
      const end = carryAt(loop, 0, "b", g + LEG_MS - 1).at;
      const drop = loop.out.at(-1)!;
      expect(Math.hypot(end.x - drop.x, end.y - drop.y)).toBeLessThan(0.1 + loopLength(loop.out) * 0.002);
    }
  });

  test("a workshop's stockpile grows with its tier alone: nothing carries to it", () => {
    const w = village.workshops.find((w) => !w.inForge)!;
    expect(yardProps({ ...w, tier: "hall" }).length).toBeGreaterThan(yardProps({ ...w, tier: "cabin" }).length);
    for (const p of allPockets(village)) expect(loopOf(village, workOf(p.id), w)?.out.at(-1)).not.toEqual(w.plot);
  });
});

import { hash } from "./colors";
const hashOf = (id: string) => hash(id);
const loopLength = (path: readonly { x: number; y: number }[]) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y), 0);
