import { describe, expect, test } from "bun:test";
import type { Sheet } from "../../model/sheet";
import { buildVillage, type Village } from "../../model/village";
import { FORGE_BODY, FORGE_YARD, footprintOf, SQUARE_HALF } from "./layout";
import { roadsOf, type Spot } from "./roads";
import { allPockets, centreOf, inBlock, inWater, obstaclesOf, roomAt, segmentGap, sitesOf, spotAt, type Block, type Site } from "./sites";

function city(n: number, commits: number): Village {
  const sheet: Sheet = new Map();
  const counts: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const name = `proj-${String(i).padStart(2, "0")}`;
    sheet.set(name, { forge: false, repo: `o/${name}` });
    counts[`o/${name}`] = commits;
  }
  for (const tool of ["yunque", "tenaza", "crisol", "buril"]) sheet.set(tool, { forge: true });
  const sessions = [...sheet.keys()].map((project, i) => ({ id: `s${i}`, project }));
  return buildVillage({ sessions }, { sheet, slots: {}, commits: counts, outside: new Set() });
}

const CITIES = [city(6, 0), city(15, 300), city(40, 2000), city(60, 2000)];

describe("site centres", () => {
  test("a site's centre is never cramped worse than its pocket, and stays near it", () => {
    for (const v of CITIES) {
      const ob = obstaclesOf(v);
      for (const p of allPockets(v).filter((p) => p.kind !== "grove")) {
        const c = centreOf(p, ob);
        expect(c.room).toBeGreaterThanOrEqual(roomAt(p.at, ob, p));
        expect(Math.hypot(c.at.x - p.at.x, c.at.y - p.at.y)).toBeLessThanOrEqual(p.id.startsWith("edge.") ? 2 : 1.75);
      }
    }
  });

  test("lanes swing wide enough of a band pocket that most have room for a lake a tile across", () => {
    for (const v of [city(6, 0), city(15, 300)]) {
      const ob = obstaclesOf(v);
      const band = allPockets(v).filter((p) => p.kind !== "grove" && !p.id.startsWith("edge."));
      const roomy = band.filter((p) => centreOf(p, ob).room >= 1.47);
      expect(roomy.length / band.length).toBeGreaterThanOrEqual(0.75);
    }
  });
});

const corners = (b: Block): Spot[] => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x, y: b.y + b.d }, { x: b.x + b.w, y: b.y + b.d }];
const blocksOf = (site: Site): Block[] => (site.kind === "quarry" ? [...site.chunks, ...site.boulders, site.mine] : []);

function boxGap(p: Spot, b: { x0: number; y0: number; x1: number; y1: number }): number {
  return Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1));
}

function offenders(v: Village): string[] {
  const net = roadsOf(v);
  const roads: [Spot, Spot, number][] = [];
  const line = (l: readonly Spot[], pad: number) => {
    for (let i = 1; i < l.length; i++) roads.push([l[i - 1]!, l[i]!, pad]);
  };
  line(net.avenue, 0.6);
  for (const l of net.lanes) line(l, 0.3);
  for (const [a, b] of net.footpaths) line([a, b], 0.2);
  const solids = v.workshops.filter((w) => !w.inForge).map((w) => {
    const f = footprintOf(w);
    return { name: w.project, box: { x0: f.x, y0: f.y, x1: f.x + f.w, y1: f.y + f.d } };
  });
  solids.push({ name: "the Forge", box: { x0: FORGE_BODY.x, y0: FORGE_BODY.y, x1: FORGE_BODY.x + FORGE_BODY.w, y1: FORGE_BODY.y + FORGE_BODY.d } });
  solids.push({ name: "the Forge yard", box: FORGE_YARD });
  solids.push({ name: "the Square", box: { x0: -SQUARE_HALF, y0: -SQUARE_HALF, x1: SQUARE_HALF, y1: SQUARE_HALF } });
  const bad: string[] = [];
  for (const site of sitesOf(v).values()) {
    const name = `${site.kind} ${site.pocket.id}`;
    for (const b of blocksOf(site)) {
      if (corners(b).some((c) => Math.hypot(c.x - site.at.x, c.y - site.at.y) > site.reach)) bad.push(`${name}: rock past its floor`);
    }
    for (const [a, b, pad] of roads) if (segmentGap(site.at, a, b) < site.reach + pad) bad.push(`${name}: on a road`);
    for (const s of solids) if (boxGap(site.at, s.box) < site.reach) bad.push(`${name}: on ${s.name}`);
    for (let n = 0; n < (site.big ? 30 : 6); n++) {
      const { at } = spotAt(site, n);
      const onPier = site.kind === "lake" && site.piers.some((p) => at.x >= p.x0 && at.x <= p.x1 && at.y >= p.y0 && at.y <= p.y1);
      if (site.kind === "lake" && inWater(site, at) && !onPier) bad.push(`${name}: spot ${n} in the water`);
      if (blocksOf(site).some((b) => inBlock(b, at, 0.05))) bad.push(`${name}: spot ${n} inside rock`);
    }
  }
  return bad;
}

describe("site clearance", () => {
  test("no quarry rock, mine or lake shore sits on a road, a building or a plate, and no spot is in water or rock", () => {
    for (const v of CITIES) expect(offenders(v)).toEqual([]);
  });

  test("every pond is a lake with a pier somewhere, and the overflow lake has long ones", () => {
    for (const v of CITIES) {
      const lakes = [...sitesOf(v).values()].filter((s) => s.kind === "lake");
      expect(lakes.some((l) => l.piers.length > 0 && !l.big)).toBe(true);
      expect(lakes.find((l) => l.big)!.piers.filter((p) => p.long).length).toBeGreaterThanOrEqual(2);
    }
  });
});
