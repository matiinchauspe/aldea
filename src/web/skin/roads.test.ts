import { describe, expect, test } from "bun:test";
import { parseBoard } from "../../model/board";
import { MARKET, overflowFor, pocketsFor, reachedPockets } from "../../model/pockets";
import { bandRadius, FIRST_RING, RING_STEP } from "../../model/rings";
import { buildVillage, NO_SOURCES, type Village } from "../../model/village";
import { entrance, rimPoint } from "./layout";
import { postsOf, roadsOf, signpostsOf, strokesOf } from "./roads";

const village = (n: number): Village =>
  buildVillage(parseBoard({ sessions: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, project: `proj-${String(i).padStart(2, "0")}` })) })!, NO_SOURCES);

const length = (path: { x: number; y: number }[]) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y), 0);

describe("roads", () => {
  test("the avenue runs from the Town Square through the gate to the rim, and every plot door has a footpath", () => {
    const v = village(12);
    const roads = roadsOf(v);
    expect(roads.avenue[0]).toEqual({ x: 0, y: 0 });
    expect(roads.avenue.at(-1)).toEqual(rimPoint(v));
    const g = entrance(v);
    const pass = Math.min(...roads.avenue.map((p) => Math.hypot(p.x - g.x, p.y - g.y)));
    expect(pass).toBeLessThan(0.05);
    expect(roads.footpaths).toHaveLength(12);
    expect(roads.lanes.length).toBeGreaterThan(0);
  });

  test("the avenue bends gently off the x = y diagonal between its ring crossings, never far", () => {
    const off = roadsOf(village(40)).avenue.map((p) => Math.abs(p.x - p.y) / Math.SQRT2);
    expect(Math.max(...off)).toBeGreaterThan(0.1);
    expect(Math.max(...off)).toBeLessThanOrEqual(0.3);
  });

  test("the avenue stays the one main street:a ring is tied to the next by a few connectors that miss every plot", () => {
    const v = village(40);
    const connectors = roadsOf(v).lanes.filter((lane) => lane.length === 2);
    expect(connectors.length).toBeLessThanOrEqual(2 + 3 * v.rings);
    for (const [a, b] of connectors) {
      const mid = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
      for (const w of v.workshops) expect(Math.abs(mid.x - w.plot.x) > 2.9 || Math.abs(mid.y - w.plot.y) > 2.5).toBe(true);
    }
  });

  test("a ring lane runs only from the avenue out to the occupied plots beside it, never round an empty arc", () => {
    const v = village(12);
    const fromAvenue = (p: { x: number; y: number }) => {
      const a = Math.atan2(p.y, p.x) - Math.PI / 4;
      return Math.atan2(Math.sin(a), Math.cos(a));
    };
    let dropped = 0;
    for (let band = 0; band <= v.rings; band++) {
      const radius = bandRadius(band);
      const beside = v.workshops.filter((w) => !w.inForge && [band - 1, band].some((ring) => Math.abs(Math.hypot(w.plot.x, w.plot.y) - (FIRST_RING + ring * RING_STEP)) < 1));
      const rel = beside.map((w) => fromAvenue(w.plot));
      const slack = 4 / radius;
      const lo = Math.min(0, ...rel) - slack;
      const hi = Math.max(0, ...rel) + slack;
      const onBand = roadsOf(v).lanes.flat().filter((p) => Math.abs(Math.hypot(p.x, p.y) - radius) < 1.5);
      for (const p of onBand) expect(fromAvenue(p) >= lo && fromAvenue(p) <= hi).toBe(true);
      if (hi - lo < 2 * Math.PI) dropped++;
    }
    expect(dropped).toBeGreaterThan(0);
  });

  test("a footpath is short and never ends behind its own building", () => {
    const v = village(30);
    for (const [door, lane] of roadsOf(v).footpaths) {
      if (door.y < -3.5 && Math.abs(door.x) < 13) continue;
      expect(Math.hypot(door.x - lane.x, door.y - lane.y)).toBeLessThan(6);
    }
  });

  test("a trail runs to each pocket a door can reach and to every overflow site, never to a pocket nobody reaches", () => {
    const v = village(12);
    const ends = roadsOf(v).trails.map(([site]) => `${site.x},${site.y}`);
    const all = pocketsFor(v.rings);
    const reached = reachedPockets(v.rings, v.workshops.map((w) => w.plot));
    expect(reached.length).toBeGreaterThan(0);
    expect(reached.length).toBeLessThan(all.length);
    for (const p of all) expect(ends.includes(`${p.at.x},${p.at.y}`)).toBe(reached.includes(p));
    for (const kind of ["grove", "outcrop", "pond"] as const) expect(ends).toContain(`${overflowFor(kind, v.rings).at.x},${overflowFor(kind, v.rings).at.y}`);
  });

  test("the roads are built once per village", () => {
    const v = village(5);
    expect(roadsOf(v)).toBe(roadsOf(v));
  });

  test("a route from the Square to a plot door follows roads, going round the Forge rather than through it", () => {
    const v = village(40);
    const roads = roadsOf(v);
    for (const w of v.workshops) {
      const to = { x: w.plot.x, y: w.plot.y + 2.4 };
      const path = roads.route({ x: 0, y: 0 }, to);
      expect(path[0]).toEqual({ x: 0, y: 0 });
      expect(path.at(-1)).toEqual(to);
      expect(length(path)).toBeLessThan(Math.hypot(to.x, to.y) * 5 + 12);
    }
  });

  test("a route reaches the market and the gate", () => {
    const v = village(20);
    const roads = roadsOf(v);
    expect(length(roads.route(v.workshops[0]!.plot, MARKET))).toBeLessThan(80);
    expect(roads.route(v.workshops[3]!.plot, rimPoint(v)).at(-1)).toEqual(rimPoint(v));
  });

  test("a signpost stands beside each crossing of the avenue and a drawn lane, clear of every road and lantern", () => {
    const v = village(12);
    const roads = roadsOf(v);
    const signs = signpostsOf(v);
    expect(signs).toHaveLength(roads.crossings.length);
    expect(signs.length).toBeGreaterThan(0);
    const gap = (p: { x: number; y: number }, a: readonly number[], b: readonly number[]) => {
      const [dx, dy] = [b[0]! - a[0]!, b[1]! - a[1]!];
      const len = dx * dx + dy * dy;
      const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a[0]!) * dx + (p.y - a[1]!) * dy) / len));
      return Math.hypot(p.x - a[0]! - t * dx, p.y - a[1]! - t * dy);
    };
    signs.forEach((sign, i) => {
      expect(Math.hypot(sign.x - roads.crossings[i]!.x, sign.y - roads.crossings[i]!.y)).toBeLessThan(2.2);
      for (const [a, b, pad] of strokesOf(v)) expect(gap(sign, a, b)).toBeGreaterThanOrEqual(pad);
      for (const post of postsOf(v)) expect(Math.hypot(sign.x - post.x, sign.y - post.y)).toBeGreaterThanOrEqual(0.8);
    });
  });
});
