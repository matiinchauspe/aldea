import { describe, expect, test } from "bun:test";
import type { Sheet } from "../../model/sheet";
import { buildVillage, type Village } from "../../model/village";
import { entrance, FORGE_BODY, FORGE_YARD, footprintOf, SQUARE_HALF } from "./layout";
import { forgePlan, yardPlan } from "./props";
import { roadsOf, type Spot } from "./roads";
import { allPockets, centreOf, keepOffOf, workSpot, inBlock, inWater, obstaclesOf, roomAt, routeOf, segmentGap, sitesOf, spotAt, trailStart, type Block, type Site } from "./sites";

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
    for (const other of sitesOf(v).values()) if (other !== site && Math.hypot(other.at.x - site.at.x, other.at.y - site.at.y) < site.reach + other.reach - 1e-6) bad.push(`${name}: on ${other.kind} ${other.pocket.id}`);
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

const onPier = (site: Site, p: Spot) => site.kind === "lake" && site.piers.some((q) => p.x >= q.x0 - 0.05 && p.x <= q.x1 + 0.05 && p.y >= q.y0 - 0.05 && p.y <= q.y1 + 0.05);

function wet(path: readonly Spot[], sites: Iterable<Site>): string[] {
  const bad: string[] = [];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    for (let k = 0; k <= 20; k++) {
      const p = { x: a.x + ((b.x - a.x) * k) / 20, y: a.y + ((b.y - a.y) * k) / 20 };
      for (const site of sites) {
        if (Math.hypot(p.x - site.at.x, p.y - site.at.y) > site.reach) continue;
        if (site.kind === "lake" && inWater(site, p) && !onPier(site, p)) bad.push(`${site.pocket.id}: through the water at ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
        if (blocksOf(site).some((r) => inBlock(r, p))) bad.push(`${site.pocket.id}: through the rock at ${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      }
    }
  }
  return bad;
}

describe("working a site", () => {
  test("an apprentice working a pond or outcrop stands at its site's spot", () => {
    for (const v of CITIES) {
      for (const site of sitesOf(v).values()) {
        for (const n of [0, 3, 14]) {
          const at = workSpot({ activity: site.kind === "lake" ? "web" : "run", site: site.pocket.id, n, at: site.pocket.at }, undefined, v);
          expect(at).toEqual(spotAt(site, n).at);
        }
      }
    }
  });

  test("the walk to and from a spot never crosses water or rock", () => {
    for (const v of CITIES) {
      const sites = [...sitesOf(v).values()];
      const route = routeOf(v);
      const bad: string[] = [];
      for (const site of sites) {
        for (let n = 0; n < (site.big ? 16 : 6); n++) {
          const { at } = spotAt(site, n);
          bad.push(...wet(route({ x: 0, y: 0 }, at), sites), ...wet(route(at, entrance(v)), sites));
        }
      }
      expect(bad).toEqual([]);
    }
  });
});

describe("what keeps off a site", () => {
  test("a trail stops at the edge of its site and crosses no other", () => {
    for (const v of CITIES) {
      const sites = sitesOf(v);
      const bad: string[] = [];
      for (const [a, b] of roadsOf(v).trails) {
        const start = trailStart(a, b, sites);
        if (!start) continue;
        for (let k = 0; k <= 40; k++) {
          const p = { x: start.x + ((b.x - start.x) * k) / 40, y: start.y + ((b.y - start.y) * k) / 40 };
          for (const site of sites.values()) if (Math.hypot(p.x - site.at.x, p.y - site.at.y) < site.reach - 0.05) bad.push(`trail from ${a.x.toFixed(1)},${a.y.toFixed(1)} into ${site.pocket.id}`);
        }
      }
      expect(bad).toEqual([]);
    }
  });

  test("no yard prop stands on a lake or a quarry", () => {
    for (const v of CITIES) {
      const keepOff = keepOffOf(v);
      const feet = v.workshops.filter((w) => !w.inForge).flatMap((w) => yardPlan(w, keepOff, []).props);
      if (v.workshops.some((w) => w.inForge)) feet.push(...forgePlan(keepOff, []).props);
      const bad: string[] = [];
      for (const { foot } of feet) {
        if (!foot) continue;
        for (const site of sitesOf(v).values()) if (boxGap(site.at, foot) < site.reach) bad.push(`prop ${JSON.stringify(foot)} on ${site.pocket.id}`);
      }
      expect(bad).toEqual([]);
    }
  });
});
