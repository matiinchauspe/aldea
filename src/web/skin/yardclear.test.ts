import { describe, expect, test } from "bun:test";
import type { Sheet } from "../../model/sheet";
import { buildVillage, type Village } from "../../model/village";
import { overflowFor, pocketsFor } from "../../model/pockets";
import { ambientPlan } from "./ambient";
import { FORGE_BODY, footprintOf, keepClear, standingSpot } from "./layout";
import { plazaProps } from "./plaza";
import { forgeProps, yardProps, type Prop } from "./props";
import { postsOf, roadsOf } from "./roads";

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Pt = readonly [number, number];
const pt = (p: { x: number; y: number }): Pt => [p.x, p.y];

/** Half the stroke in tiles per road kind (avenue 36px, lane 17, path 9, trail 6) plus a margin. */
const AVENUE = 0.7;
const LANE = 0.38;
const FOOTPATH = 0.3;
const TRAIL = 0.3;

function city(n: number, commits: number): Village {
  const sheet: Sheet = new Map();
  const counts: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const name = `proj-${String(i).padStart(2, "0")}`;
    sheet.set(name, { forge: false, repo: `o/${name}` });
    counts[`o/${name}`] = commits;
  }
  const sessions = [...sheet.keys()].map((project, i) => ({ id: `s${i}`, project }));
  return buildVillage({ sessions }, { sheet, slots: {}, commits: counts, outside: new Set() });
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

const corners = (r: Rect): Pt[] => [[r.x0, r.y0], [r.x1, r.y0], [r.x0, r.y1], [r.x1, r.y1], [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2]];
const inside = (p: Pt, r: Rect, pad: number) => p[0] > r.x0 - pad && p[0] < r.x1 + pad && p[1] > r.y0 - pad && p[1] < r.y1 + pad;
const overlap = (a: Rect, b: Rect, pad: number) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad;
const rectOf = (f: { x: number; y: number; w: number; d: number }): Rect => ({ x0: f.x, y0: f.y, x1: f.x + f.w, y1: f.y + f.d });

/** Nearest approach of a rectangle to a polyline, sampling its edges and the line. */
function nearest(r: Rect, line: readonly Pt[]): number {
  let best = Infinity;
  const edge: Pt[] = [];
  for (let i = 0; i <= 8; i++) {
    const u = i / 8;
    edge.push([r.x0 + (r.x1 - r.x0) * u, r.y0], [r.x0 + (r.x1 - r.x0) * u, r.y1], [r.x0, r.y0 + (r.y1 - r.y0) * u], [r.x1, r.y0 + (r.y1 - r.y0) * u]);
  }
  for (let i = 1; i < line.length; i++) {
    for (const p of edge) best = Math.min(best, distToSegment(p, line[i - 1]!, line[i]!));
    const a = line[i - 1]!;
    const b = line[i]!;
    for (let k = 0; k <= 20; k++) {
      const q: Pt = [a[0] + ((b[0] - a[0]) * k) / 20, a[1] + ((b[1] - a[1]) * k) / 20];
      if (inside(q, r, 0)) return 0;
    }
  }
  return best;
}

function offenders(v: Village): string[] {
  const net = roadsOf(v);
  const asLine = (l: readonly { x: number; y: number }[]): Pt[] => l.map((p) => [p.x, p.y]);
  const strokes: [string, Pt[], number][] = [["avenue", asLine(net.avenue), AVENUE]];
  net.lanes.forEach((l, i) => strokes.push([`lane ${i}`, asLine(l), LANE]));
  net.footpaths.forEach(([a, b], i) => strokes.push([`footpath ${i}`, asLine([a, b]), FOOTPATH]));
  net.trails.forEach((t, i) => strokes.push([`trail ${i}`, asLine(t), TRAIL]));

  const bodies = v.workshops.filter((w) => !w.inForge).map((w) => ({ name: w.project, rect: rectOf(footprintOf(w)) }));
  if (v.workshops.some((w) => w.inForge)) bodies.push({ name: "the Forge", rect: rectOf(FORGE_BODY) });

  const owned: { name: string; prop: Prop; own?: string }[] = [];
  for (const w of v.workshops) if (!w.inForge) for (const prop of yardProps(w)) owned.push({ name: `${w.project} yard`, prop, own: w.project });
  if (v.workshops.some((w) => w.inForge)) for (const prop of forgeProps()) owned.push({ name: "forge yard", prop, own: "the Forge" });
  for (const prop of plazaProps(0)) owned.push({ name: "square", prop });

  const bad: string[] = [];
  owned.forEach(({ name, prop, own }, n) => {
    const foot = prop.foot;
    if (!foot) {
      bad.push(`${name} prop ${n} has no foot`);
      return;
    }
    for (const [what, line, pad] of strokes) if (nearest(foot, line) < pad) bad.push(`${name} prop ${n} on ${what} d=${nearest(foot, line).toFixed(2)} foot=${JSON.stringify(foot)}`);
    for (const body of bodies) if (body.name !== own && overlap(foot, body.rect, 0.05)) bad.push(`${name} prop ${n} in ${body.name}`);
    for (const w of v.workshops) {
      if (w.inForge) continue;
      for (let i = 0; i < 6; i++) if (inside(pt(standingSpot(w, i)), foot, 0.35)) bad.push(`${name} prop ${n} on ${w.project} spot ${i}`);
    }
  });

  for (const post of postsOf(v)) {
    const p: Pt = [post.x, post.y];
    for (const [what, line, pad] of strokes) if (nearest({ x0: p[0], y0: p[1], x1: p[0], y1: p[1] }, line) < pad - 0.15) bad.push(`post ${p[0].toFixed(1)},${p[1].toFixed(1)} on ${what}`);
    for (const body of bodies) if (inside(p, body.rect, 0.1)) bad.push(`post ${p[0].toFixed(1)},${p[1].toFixed(1)} in ${body.name}`);
  }

  const roads: [Pt, Pt][] = [];
  for (const [, line] of strokes) for (let i = 1; i < line.length; i++) roads.push([line[i - 1]!, line[i]!]);
  const ambient = ambientPlan({
    radius: 20,
    roads: roads.map(([a, b]) => [[a[0], a[1]], [b[0], b[1]]]),
    clear: keepClear(v),
    yards: v.workshops.filter((w) => !w.inForge).map((w) => ({ ...footprintOf(w), hall: w.tier === "hall", grown: w.tier !== "cabin", key: w.plot.x * 1.7 + w.plot.y })),
    burrows: [],
    ponds: pocketsFor(v.rings).filter((p) => p.kind === "pond"),
    overflowPond: overflowFor("pond", v.rings),
  });
  for (const c of ambient.critters) {
    if (c.kind === "rabbit") continue;
    const home: Pt = [c.hx, c.hy];
    for (const { name, prop } of owned) if (prop.foot && inside(home, prop.foot, 0.1)) bad.push(`${c.kind} home under a ${name} prop`);
  }
  for (const pier of ambient.piers) {
    for (const { name, prop } of owned) if (prop.foot && overlap(prop.foot, { x0: Math.min(pier.x0, pier.x1), x1: Math.max(pier.x0, pier.x1), y0: Math.min(pier.y0, pier.y1), y1: Math.max(pier.y0, pier.y1) }, 0)) bad.push(`pier under a ${name} prop`);
  }
  return bad;
}

describe("yard props, posts and the Square", () => {
  for (const [name, commits] of [["Cabins", 0], ["Houses", 300], ["Halls", 2000]] as const) {
    test(`nothing new sits on a road, a building or a standing spot when every project is a ${name.slice(0, -1)}`, () => {
      for (const n of [6, 15, 40, 60]) expect({ n, bad: offenders(city(n, commits)) }).toEqual({ n, bad: [] });
    });
  }
});
