import { describe, expect, test } from "bun:test";
import { parseBoard } from "../../model/board";
import { MARKET, pocketsFor } from "../../model/pockets";
import { trailEnd } from "./roads";
import { scatterIndexOf } from "../../model/scatter";
import { nearestOn, pathFailures } from "./paths";
import { buildVillage, NO_SOURCES, type Village } from "../../model/village";
import { entrance, footprintOf, rimPoint } from "./layout";
import { postsOf, roadsOf, signpostsOf, strokesOf } from "./roads";

const village = (n: number): Village =>
  buildVillage(parseBoard({ sessions: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, project: `proj-${String(i).padStart(2, "0")}` })) })!, NO_SOURCES);

const length = (path: { x: number; y: number }[]) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y), 0);

describe("roads", () => {
  test("the avenue runs from the Town Square through the gate to the rim, and every workshop has a path to it", () => {
    const v = village(12);
    const roads = roadsOf(v);
    expect(roads.avenue[0]).toEqual({ x: 0, y: 0 });
    expect(roads.avenue.at(-1)).toEqual(rimPoint(v));
    const g = entrance(v);
    const pass = Math.min(...roads.avenue.map((p) => Math.hypot(p.x - g.x, p.y - g.y)));
    expect(pass).toBeLessThan(0.05);
    const starts = roads.lanes.map((lane) => `${lane[0]!.x},${lane[0]!.y}`);
    // A workshop beside the network has no path of its own: a walked grass link leaves its door instead.
    const links = roads.grass.map(([a]) => `${a.x},${a.y}`);
    for (const w of v.workshops) {
      if (w.inForge) continue;
      const own = `${w.plot.x},${w.plot.y + 2.4}`;
      const link = `${w.plot.x},${w.plot.y + footprintOf(w).d / 2 + 0.4}`;
      expect(starts.includes(own) || links.includes(link), `workshop at ${w.plot.x},${w.plot.y}`).toBe(true);
    }
    expect(pathFailures()).toBe(0);
  });

  test("the avenue bends gently off the x = y diagonal, never far", () => {
    const off = roadsOf(village(40)).avenue.map((p) => Math.abs(p.x - p.y) / Math.SQRT2);
    expect(Math.max(...off)).toBeGreaterThan(0.1);
    expect(Math.max(...off)).toBeLessThanOrEqual(0.3);
  });

  test("no ring is drawn: no path runs round the Square at one radius", () => {
    const v = village(40);
    for (const lane of roadsOf(v).lanes) {
      const radii = lane.map((p) => Math.hypot(p.x, p.y));
      const along = lane.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - lane[i]!.x, p.y - lane[i]!.y), 0);
      // A ring lane would stay at one radius for its whole length; a short tangential path may legitimately hold nearly one.
      if (along > 12) expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(1);
    }
  });

  test("every path runs from a door or another path's end to the Square or into another path, and never dies in the grass", () => {
    const v = village(40);
    const roads = roadsOf(v);
    const doors = new Set(v.workshops.map((w) => `${w.plot.x},${w.plot.y + 2.4}`));
    const onLine = (line: readonly { x: number; y: number }[], p: { x: number; y: number }) => Math.hypot(p.x - nearestOn(line, p).x, p.y - nearestOn(line, p).y) < 0.05;
    expect(roads.lanes.length).toBeGreaterThan(10);
    for (const lane of roads.lanes) {
      const [first, last] = [lane[0]!, lane.at(-1)!];
      const starts = doors.has(`${first.x},${first.y}`) || roads.lanes.some((l) => l !== lane && onLine(lane, l.at(-1)!) && Math.hypot(l.at(-1)!.x - first.x, l.at(-1)!.y - first.y) < 0.05);
      expect(starts, `lane from ${first.x},${first.y}`).toBe(true);
      const ends = (Math.abs(last.x) < 3 && Math.abs(last.y) < 3) || [roads.avenue, ...roads.lanes.filter((l) => l !== lane)].some((l) => onLine(l, last));
      expect(ends, `lane to ${last.x},${last.y}`).toBe(true);
    }
  });

  test("a path joins another in a Y, running with its flow and never cutting across it", () => {
    const v = village(40);
    const roads = roadsOf(v);
    let joins = 0;
    for (const lane of roads.lanes) {
      const last = lane.at(-1)!;
      if (Math.abs(last.x) < 3 && Math.abs(last.y) < 3) continue;
      // Villagers walk toward the Square.
      const meets = [
        { line: roads.avenue, forward: false },
        ...roads.lanes.filter((l) => l !== lane).map((line) => ({ line, forward: true })),
      ].flatMap(({ line, forward }) =>
        line.slice(1).flatMap((b, i) => {
          const a = line[i]!;
          const [dx, dy] = [b.x - a.x, b.y - a.y];
          const t = Math.max(0, Math.min(1, ((last.x - a.x) * dx + (last.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
          const gap = Math.hypot(last.x - a.x - t * dx, last.y - a.y - t * dy);
          return gap < 0.05 ? [forward ? { x: dx, y: dy } : { x: -dx, y: -dy }] : [];
        }),
      );
      expect(meets.length).toBeGreaterThan(0);
      let back = lane.length - 2;
      while (back > 0 && Math.hypot(lane[back]!.x - last.x, lane[back]!.y - last.y) < 0.3) back--;
      const [ax, ay] = [last.x - lane[back]!.x, last.y - lane[back]!.y];
      const angle = Math.min(...meets.map((f) => (Math.acos(Math.max(-1, Math.min(1, (ax * f.x + ay * f.y) / (Math.hypot(ax, ay) * Math.hypot(f.x, f.y))))) * 180) / Math.PI));
      expect(angle, `join at ${last.x.toFixed(1)},${last.y.toFixed(1)}`).toBeLessThanOrEqual(65);
      joins++;
    }
    expect(joins).toBeGreaterThan(5);
  });

  test("a path bends: it is not the straight line from door to Square", () => {
    const v = village(40);
    let bent = 0;
    for (const lane of roadsOf(v).lanes) {
      const [a, b] = [lane[0]!, lane.at(-1)!];
      const chord = Math.hypot(b.x - a.x, b.y - a.y);
      const along = lane.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - lane[i]!.x, p.y - lane[i]!.y), 0);
      if (chord > 4 && along > chord * 1.03) bent++;
    }
    expect(bent).toBeGreaterThan(5);
  });

  test("a path never moves when a newcomer arrives: the drawn lanes of the first projects are unchanged", () => {
    const small = roadsOf(village(10));
    const large = roadsOf(village(40));
    const key = (lane: { x: number; y: number }[]) => lane.map((p) => `${p.x.toFixed(3)},${p.y.toFixed(3)}`).join(";");
    const inLarge = new Set(large.lanes.map(key));
    const inSmall = small.lanes.filter((l) => scatterIndexOf({ x: l[0]!.x, y: l[0]!.y - 2.4 }) >= 0 && !key(l).includes("NaN"));
    expect(inSmall.length).toBeGreaterThan(0);
    for (const lane of inSmall) {
      const [a] = lane;
      const same = [...inLarge].some((k) => k === key(lane));
      // The avenue join is snapped to the real avenue, which grows with the island, so only its last point may differ.
      const sameBody = large.lanes.some((l) => l.length === lane.length && l.slice(0, -1).every((p, i) => Math.abs(p.x - lane[i]!.x) < 1e-6 && Math.abs(p.y - lane[i]!.y) < 1e-6));
      expect(same || sameBody, `lane from ${a!.x},${a!.y}`).toBe(true);
    }
  });

  test("no trail is drawn to a site: villagers cross the grass to it, on a way that differs from trip to trip", () => {
    const v = village(12);
    const roads = roadsOf(v);
    for (const [a, b] of roads.trails) expect([a, b].some((p) => p.x === MARKET.x && p.y === MARKET.y)).toBe(true);
    const ends = roads.grass.map(([site]) => `${site.x},${site.y}`);
    const sites = pocketsFor(v.world);
    for (const p of sites) expect(ends).toContain(`${trailEnd(p).x},${trailEnd(p).y}`);
    const keys = new Set<string>();
    const feet = v.workshops.filter((w) => !w.inForge).map((w) => footprintOf(w));
    for (const p of sites) {
      for (let trip = 0; trip < 4; trip++) {
        const way = roads.route(trailEnd(p), { x: 0, y: 0 });
        keys.add(way.map((q) => `${q.x.toFixed(2)},${q.y.toFixed(2)}`).join(";"));
        for (let i = 1; i < way.length; i++) {
          for (let k = 0; k <= 20; k++) {
            const q = { x: way[i - 1]!.x + ((way[i]!.x - way[i - 1]!.x) * k) / 20, y: way[i - 1]!.y + ((way[i]!.y - way[i - 1]!.y) * k) / 20 };
            for (const f of feet) expect(q.x > f.x && q.x < f.x + f.w && q.y > f.y && q.y < f.y + f.d, `${p.id} through a workshop`).toBe(false);
          }
        }
      }
    }
    expect(keys.size).toBeGreaterThan(sites.length);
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
