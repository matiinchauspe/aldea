import { describe, expect, test } from "bun:test";
import type { Sheet } from "../../model/sheet";
import { parseBoard } from "../../model/board";
import { buildVillage, type Village } from "../../model/village";
import { campsOf, dropOf, withCamps, workDiscs } from "./camps";
import { loopOf } from "./carry";
import { entrance, FORGE_BODY, FORGE_YARD, footprintOf, islandRadius, keepClear, OUTSKIRTS_HALF, SQUARE_HALF } from "./layout";
import { forgePlan, yardPlan, yardProps } from "./props";
import { roadsOf, strokesOf, type Spot } from "./roads";
import { marketBox, marketsFor, spotOf } from "../../model/pockets";
import { allPockets, keepOffOf, workSpot, inBlock, inWater, routeOf, segmentGap, sitesOf, spotAt, trailStart, type Block, type Lake, type Site } from "./sites";

const tool = { name: "Bash", ts: "2026-12-14T10:00:00.000Z" };

function city(n: number, commits: number, busy = 0): Village {
  const sheet: Sheet = new Map();
  const counts: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const name = `proj-${String(i).padStart(2, "0")}`;
    sheet.set(name, { forge: false, repo: `o/${name}` });
    counts[`o/${name}`] = commits;
  }
  for (const tool of ["yunque", "tenaza", "crisol", "buril"]) sheet.set(tool, { forge: true });
  const sessions: object[] = [...sheet.keys()].map((project, i) => ({ id: `s${i}`, project }));
  const projects = [...sheet.keys()];
  for (let i = 0; i < busy; i++) {
    const name = ["Bash", "WebFetch", "Agent"][i % 3]!;
    sessions.push({ id: `b${String(i).padStart(3, "0")}`, project: projects[i % projects.length], lastTool: { ...tool, name }, ...(name === "Bash" ? { lastSignal: { kind: "shell", tool: "Bash", command: "bun test" } } : {}) });
  }
  return buildVillage(parseBoard({ sessions })!, { sheet, slots: {}, commits: counts, outside: new Set() });
}

/** The last one is crowded past every quarry, lake and hunting ground, so extra sites open. */
const CITIES = [city(6, 0), city(15, 300), city(40, 2000), city(60, 2000), city(15, 300, 240)];

describe("sites", () => {
  test("a lake or quarry stands where the model puts it, with a spot for every agent it holds", () => {
    for (const v of CITIES) {
      const sites = sitesOf(v);
      for (const p of allPockets(v).filter((p) => p.kind === "quarry" || p.kind === "lake")) {
        const site = sites.get(p.id)!;
        expect(site.at).toEqual(p.at);
        expect(site.spots.length).toBeGreaterThanOrEqual(p.spots);
      }
    }
  });

  test("a hunting ground stands where the model puts it, a meadow with game and a spot for every agent it holds", () => {
    for (const v of CITIES) {
      const grounds = allPockets(v).filter((p) => p.kind === "hunting");
      expect(grounds.length).toBeGreaterThan(0);
      for (const p of grounds) {
        const site = sitesOf(v).get(p.id)!;
        expect(site.kind).toBe("hunting");
        expect(site.at).toEqual(p.at);
        expect(site.spots.length).toBeGreaterThanOrEqual(p.spots);
        if (site.kind === "hunting") for (const g of site.game) expect(Math.hypot(g.at.x - site.at.x, g.at.y - site.at.y)).toBeLessThan(site.reach - 0.5);
      }
    }
  });

  test("the crowded city opens extra quarries, lakes and hunting grounds", () => {
    const ids = [...sitesOf(CITIES.at(-1)!).keys()];
    for (const kind of ["quarry", "lake", "hunting"]) expect(ids.some((id) => id.startsWith(`extra.${kind}.`))).toBe(true);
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
  for (const p of allPockets(v).filter((p) => p.kind === "grove" || p.kind === "forest")) {
    for (let n = 0; n < p.spots; n++) {
      const at = spotOf(p, n);
      for (const [a, b, pad] of roads) if (segmentGap(at, a, b) < pad) bad.push(`${p.id}: spot ${n} on a road`);
      for (const s of solids) if (boxGap(at, s.box) < 0.3) bad.push(`${p.id}: spot ${n} on ${s.name}`);
    }
  }
  return bad;
}

describe("site clearance", () => {
  test("no quarry rock, mine or lake shore sits on a road, a building or a plate, and no spot is in water or rock", () => {
    for (const v of CITIES) expect(offenders(v)).toEqual([]);
  });

  test("lakes have piers, and an extra lake has long ones", () => {
    for (const v of CITIES) {
      const lakes = [...sitesOf(v).values()].filter((s) => s.kind === "lake");
      expect(lakes.some((l) => l.piers.length > 0 && !l.big)).toBe(true);
    }
    const extra = [...sitesOf(CITIES.at(-1)!).values()].find((s): s is Lake => s.kind === "lake" && s.big)!;
    expect(extra.piers.filter((p) => p.long).length).toBeGreaterThanOrEqual(2);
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
  test("an agent working a lake or quarry stands at its site's spot", () => {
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

describe("carrying a load", () => {
  test("the loop between a spot and its camp never crosses water or rock", () => {
    for (const v of CITIES) {
      const sites = [...sitesOf(v).values()];
      const bad: string[] = [];
      for (const p of allPockets(v)) {
        if (!campsOf(v).has(p.id)) continue;
        const site = sitesOf(v).get(p.id);
        for (let n = 0; n < (site?.big ? 16 : 6); n++) {
          const loop = loopOf(v, { activity: p.kind === "lake" ? "web" : "run", site: p.id, n, at: spotOf(p, n) }, undefined);
          if (loop) bad.push(...wet(loop.out, sites));
        }
      }
      expect(bad).toEqual([]);
    }
  });
});

describe("what keeps off a site", () => {
  test("a crossing to a site stops at the edge of its site and crosses no other", () => {
    for (const v of CITIES) {
      const sites = sitesOf(v);
      const bad: string[] = [];
      for (const [a, b] of roadsOf(v).grass) {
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

describe("camps", () => {
  test("every forest, quarry, lake and hunting ground has a camp, and no grove or gold mine does", () => {
    const KIND = { forest: "lumber", quarry: "mining", lake: "dock", hunting: "post" } as Record<string, string>;
    for (const v of CITIES) {
      const camps = campsOf(v);
      for (const p of allPockets(v)) expect(camps.has(p.id)).toBe(p.kind in KIND);
      for (const p of allPockets(v)) if (camps.has(p.id)) expect(camps.get(p.id)!.kind as string).toBe(KIND[p.kind]!);
    }
  });

  test("no camp sits on a road, a building, a site, a spot, another camp or off the island", () => {
    for (const v of CITIES) {
      const strokes = strokesOf(v);
      const solids = [...keepClear(v), { x0: FORGE_BODY.x, y0: FORGE_BODY.y, x1: FORGE_BODY.x + FORGE_BODY.w, y1: FORGE_BODY.y + FORGE_BODY.d }];
      const discs = workDiscs(v);
      const camps = [...campsOf(v).values()];
      const spots = allPockets(v).filter((p) => p.kind === "forest" || p.kind === "grove").flatMap((p) => Array.from({ length: p.spots }, (_, n) => spotOf(p, n)));
      const R = islandRadius(v);
      const bad: string[] = [];
      for (const camp of camps) {
        const { box } = camp;
        for (let x = box.x0; x <= box.x1 + 1e-6; x += 0.2) {
          for (let y = box.y0; y <= box.y1 + 1e-6; y += 0.2) {
            const p = { x, y };
            const at = `${camp.id} at ${x.toFixed(1)},${y.toFixed(1)}`;
            for (const [a, b, pad] of strokes) if (segmentGap(p, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }) < pad) bad.push(`${at}: on a road`);
            for (const s of solids) if (x > s.x0 && x < s.x1 && y > s.y0 && y < s.y1) bad.push(`${at}: on a building`);
            for (const d of discs) if (Math.hypot(x - d.c.x, y - d.c.y) < d.r) bad.push(`${at}: in ${d.id}`);
            for (const q of camps) if (q !== camp && x > q.box.x0 && x < q.box.x1 && y > q.box.y0 && y < q.box.y1) bad.push(`${at}: in ${q.id}'s camp`);
            for (const s of spots) if (Math.hypot(x - s.x, y - s.y) < 0.3) bad.push(`${at}: on a spot`);
            if (Math.max(Math.abs(x), Math.abs(y)) > R - 1) bad.push(`${at}: off the island`);
          }
        }
      }
      expect(bad).toEqual([]);
    }
  });

  test("every drop stands outside its camp's box, within reach of it", () => {
    for (const v of CITIES) {
      for (const camp of campsOf(v).values()) {
        const { box } = camp;
        for (let n = 0; n < 5; n++) {
          const drop = dropOf(camp, n);
          expect(drop.x < box.x0 || drop.x > box.x1 || drop.y < box.y0 || drop.y > box.y1).toBe(true);
          expect(Math.hypot(drop.x - camp.at.x, drop.y - camp.at.y)).toBeLessThan(2.5);
        }
      }
    }
  });
});

function marketOffenders(v: Village): string[] {
  const bad: string[] = [];
  const keep = withCamps(keepOffOf(v), v);
  const overlap = (a: { x0: number; y0: number; x1: number; y1: number }, b: typeof a) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const o = v.outskirts;
  const solids = [
    ...v.workshops.filter((w) => !w.inForge).map((w) => {
      const f = footprintOf(w);
      return { name: w.project, box: { x0: f.x, y0: f.y, x1: f.x + f.w, y1: f.y + f.d } };
    }),
    { name: "the Forge yard", box: FORGE_YARD },
    { name: "the Square", box: { x0: -SQUARE_HALF, y0: -SQUARE_HALF, x1: SQUARE_HALF, y1: SQUARE_HALF } },
    { name: "the Outskirts camp", box: { x0: o.x - OUTSKIRTS_HALF, y0: o.y - OUTSKIRTS_HALF, x1: o.x + OUTSKIRTS_HALF, y1: o.y + OUTSKIRTS_HALF } },
  ];
  const yard = v.workshops.filter((w) => !w.inForge).flatMap((w) => yardProps(w, keep).flatMap((p) => (p.foot ? [{ name: `${w.project}'s yard`, box: p.foot }] : [])));
  const others = marketsFor(v.world);
  for (const m of others) {
    const box = marketBox(m);
    for (const s of [...solids, ...yard]) if (overlap(box, s.box)) bad.push(`${m.id}: on ${s.name}`);
    for (const [a, b, pad] of strokesOf(v)) {
      const [pa, pb] = [{ x: a[0], y: a[1] }, { x: b[0], y: b[1] }];
      for (let k = 0; k <= 8; k++) {
        const p = { x: pa.x + ((pb.x - pa.x) * k) / 8, y: pa.y + ((pb.y - pa.y) * k) / 8 };
        if (boxGap(p, box) < pad) {
          bad.push(`${m.id}: on a road`);
          break;
        }
      }
    }
    for (const site of sitesOf(v).values()) if (boxGap(site.at, box) < site.reach) bad.push(`${m.id}: on ${site.pocket.id}`);
    for (const other of others) if (other !== m && overlap(box, marketBox(other))) bad.push(`${m.id}: on ${other.id}`);
  }
  return bad;
}

describe("market clearance", () => {
  test("a Market sits on no building, yard prop, road, site, camp or other Market", () => {
    for (const v of CITIES) expect(marketOffenders(v)).toEqual([]);
  });

  test("the village has more Markets as it grows", () => {
    const counts = CITIES.slice(0, 4).map((v) => marketsFor(v.world).length);
    expect(counts[0]).toBeGreaterThanOrEqual(1);
    expect(counts[3]).toBeGreaterThan(counts[0]!);
  });
});

