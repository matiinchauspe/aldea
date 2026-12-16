import { describe, expect, test } from "bun:test";
import type { Sheet } from "../../model/sheet";
import { buildVillage, type Village } from "../../model/village";
import { FORGE_BODY, FORGE_DOOR, footprintOf } from "./layout";
import { roadsOf, type Spot } from "./roads";

/** A lane is about half a tile wide and a footpath a quarter, so these keep the stroke off the wall. */
const LANE_CLEARANCE = 0.38;
const FOOTPATH_CLEARANCE = 0.35;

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

interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function crosses(a: Spot, b: Spot, rect: Rect, pad: number): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.1));
  for (let i = 0; i <= steps; i++) {
    const x = a.x + ((b.x - a.x) * i) / steps;
    const y = a.y + ((b.y - a.y) * i) / steps;
    if (x > rect.x0 - pad && x < rect.x1 + pad && y > rect.y0 - pad && y < rect.y1 + pad) return true;
  }
  return false;
}

const rectOf = (f: { x: number; y: number; w: number; d: number }): Rect => ({ x0: f.x, y0: f.y, x1: f.x + f.w, y1: f.y + f.d });

function offenders(v: Village): string[] {
  const roads = roadsOf(v);
  const bodies = v.workshops.filter((w) => !w.inForge).map((w) => ({ project: w.project, rect: rectOf(footprintOf(w)) }));
  bodies.push({ project: "the Forge", rect: rectOf(FORGE_BODY) });
  const lines: Spot[][] = [roads.avenue, ...roads.lanes, ...roads.trails.map((t) => [...t]), ...roads.grass.map((t) => [...t])];
  const bad: string[] = [];
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      for (const body of bodies) if (crosses(line[i - 1]!, line[i]!, body.rect, LANE_CLEARANCE)) bad.push(`${body.project} at ${line[i]!.x.toFixed(1)},${line[i]!.y.toFixed(1)}`);
    }
  }
  const doors = new Map(v.workshops.filter((w) => !w.inForge).map((w) => [`${w.plot.x},${w.plot.y + footprintOf(w).d / 2 + 0.4}`, w.project]));
  doors.set(`${FORGE_DOOR.x + 0.8},${FORGE_DOOR.y}`, "the Forge");
  for (const [door, lane] of roads.footpaths) {
    const own = doors.get(`${door.x},${door.y}`);
    for (const body of bodies) {
      if (body.project === own) continue;
      if (crosses(door, lane, body.rect, FOOTPATH_CLEARANCE)) bad.push(`footpath of ${own} over ${body.project}`);
    }
  }
  return bad;
}

describe("roads and buildings", () => {
  for (const [name, commits] of [["Cabins", 0], ["Houses", 300], ["Halls", 2000]] as const) {
    test(`no road crosses or brushes a building when every project is a ${name.slice(0, -1)}`, () => {
      for (const n of [6, 15, 40, 60]) expect(offenders(city(n, commits))).toEqual([]);
    });
  }
});
