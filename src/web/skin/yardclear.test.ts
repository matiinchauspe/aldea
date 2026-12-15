import { describe, expect, test } from "bun:test";
import type { Sheet } from "../../model/sheet";
import { buildVillage, type Village } from "../../model/village";
import { overflowFor, pocketsFor } from "../../model/pockets";
import { ambientPlan } from "./ambient";
import { forgeDepth } from "./forge";
import { FORGE_BODY, FORGE_YARD, footprintOf, keepClear, standingSpot } from "./layout";
import { plazaProps } from "./plaza";
import { forgePlan, yardPlan, type Foot, type Prop } from "./props";
import { keepOffOf, postsOf, strokesOf } from "./roads";

type Rect = { x0: number; y0: number; x1: number; y1: number };
type Pt = readonly [number, number];
const pt = (p: { x: number; y: number }): Pt => [p.x, p.y];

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

/** What the yards must keep off before any of them is placed: the Square's props and the piers. */
function groundTaken(v: Village): Foot[] {
  const piers = ambientPlan({ radius: 20, roads: strokesOf(v).map(([a, b]) => [[a[0], a[1]], [b[0], b[1]]]), clear: keepClear(v), yards: [], burrows: [], ponds: pocketsFor(v.rings).filter((p) => p.kind === "pond"), overflowPond: overflowFor("pond", v.rings), pockets: [], overflows: [] }).piers;
  return [...plazaProps(0).flatMap((p) => (p.foot ? [p.foot] : [])), ...piers.map((p) => ({ x0: Math.min(p.x0, p.x1), x1: Math.max(p.x0, p.x1), y0: Math.min(p.y0, p.y1), y1: Math.max(p.y0, p.y1) }))];
}

function offenders(v: Village): string[] {
  const strokes = strokesOf(v);
  const keepOff = keepOffOf(v);

  const bodies = v.workshops.filter((w) => !w.inForge).map((w) => ({ name: w.project, rect: rectOf(footprintOf(w)) }));
  if (v.workshops.some((w) => w.inForge)) bodies.push({ name: "the Forge", rect: rectOf(FORGE_BODY) });

  const owned: { name: string; prop: Prop; own?: string; roadsOk?: boolean }[] = [];
  const taken = groundTaken(v);
  for (const w of v.workshops) if (!w.inForge) for (const prop of yardPlan(w, keepOff, taken).props) owned.push({ name: `${w.project} yard`, prop, own: w.project });
  if (v.workshops.some((w) => w.inForge)) for (const prop of forgePlan(keepOff, taken).props) owned.push({ name: "forge yard", prop, own: "the Forge" });
  // The avenue, two lanes and a trail run into the fountain by design, so only the well and the stall keep off roads.
  plazaProps(0).forEach((prop, i) => owned.push({ name: "square", prop, roadsOk: i === 0 }));

  const bad: string[] = [];
  owned.forEach((a, i) => owned.slice(i + 1).forEach((b) => { if (a.prop.foot && b.prop.foot && overlap(a.prop.foot, b.prop.foot, 0)) bad.push(`${a.name} and ${b.name} props overlap`); }));
  owned.forEach(({ name, prop, own, roadsOk }, n) => {
    const foot = prop.foot;
    if (!foot) {
      bad.push(`${name} prop ${n} has no foot`);
      return;
    }
    if (!roadsOk) strokes.forEach(([a, b, pad], i) => { const d = nearest(foot, [a, b]); if (d < pad) bad.push(`${name} prop ${n} on stroke ${i} d=${d.toFixed(2)} foot=${JSON.stringify(foot)}`); });
    for (const body of bodies) if (body.name !== own && overlap(foot, body.rect, 0.05)) bad.push(`${name} prop ${n} in ${body.name}`);
    for (const w of v.workshops) {
      if (w.inForge) continue;
      for (let i = 0; i < 6; i++) if (nearest(foot, [pt(standingSpot(w, i)), pt(standingSpot(w, i))]) < 0.35) bad.push(`${name} prop ${n} on ${w.project} spot ${i}`);
    }
  });

  for (const post of postsOf(v)) {
    const p: Pt = [post.x, post.y];
    strokes.forEach(([a, b, pad], i) => { if (nearest({ x0: p[0], y0: p[1], x1: p[0], y1: p[1] }, [a, b]) < pad - 0.15) bad.push(`post ${p[0].toFixed(1)},${p[1].toFixed(1)} on stroke ${i}`); });
    for (const body of bodies) if (inside(p, body.rect, 0.1)) bad.push(`post ${p[0].toFixed(1)},${p[1].toFixed(1)} in ${body.name}`);
  }

  const ambient = ambientPlan({
    radius: 20,
    roads: strokes.map(([a, b]) => [[a[0], a[1]], [b[0], b[1]]]),
    clear: keepClear(v),
    yards: v.workshops.filter((w) => !w.inForge).map((w) => ({ ...footprintOf(w), hall: w.tier === "hall", grown: w.tier !== "cabin", key: w.plot.x * 1.7 + w.plot.y })),
    blocked: owned.flatMap(({ prop }) => (prop.foot ? [prop.foot] : [])),
    burrows: [],
    ponds: pocketsFor(v.rings).filter((p) => p.kind === "pond"),
    overflowPond: overflowFor("pond", v.rings),
    pockets: [],
    overflows: [],
  });
  for (const c of ambient.critters) {
    if (c.kind === "rabbit") continue;
    const home: Pt = [c.hx, c.hy];
    for (const { name, prop } of owned) if (prop.foot && inside(home, prop.foot, 0.1)) bad.push(`${c.kind} home under a ${name} prop`);
  }
  if (v.workshops.some((w) => w.inForge)) {
    const front = { x0: FORGE_BODY.x + FORGE_BODY.w, y0: FORGE_YARD.y0, x1: FORGE_YARD.x1, y1: FORGE_YARD.y1 };
    for (const { name, prop } of owned) {
      const foot = prop.foot!;
      if (name === "square" && overlap(foot, rectOf({ x: FORGE_YARD.x0, y: FORGE_YARD.y0, w: FORGE_YARD.x1 - FORGE_YARD.x0, d: FORGE_YARD.y1 - FORGE_YARD.y0 }), 0)) bad.push(`square prop in the Forge yard`);
      if (name !== "forge yard") continue;
      if (overlap(foot, front, 0)) bad.push(`forge prop ${JSON.stringify(foot)} on the cobbled front`);
      // The Forge sorts on one depth key, so a prop behind its back wall must sort before it or it paints over the roof.
      if (foot.x1 <= FORGE_BODY.x && (foot.x0 + foot.x1) / 2 + (foot.y0 + foot.y1) / 2 >= forgeDepth) bad.push(`forge prop ${JSON.stringify(foot)} paints over the roof`);
      for (const p of pocketsFor(v.rings)) if (inside([p.at.x, p.at.y], foot, 0.9)) bad.push(`forge prop ${JSON.stringify(foot)} on pocket ${p.id}`);
    }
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

/** The prototype gives every yard a barrel, a crate and a stock pile; a richer tier must never end up thinner. */
const MIN_PER_YARD = { cabin: 4, house: 8, hall: 12 } as const;
/** Pinched inner-ring Hall yards may run out of ground, so a small share may go unplaced. */
const LAST_RESORT = { cabin: 0, house: 0, hall: 0.02 } as const;

describe("yard density", () => {
  for (const [tier, commits] of [["cabin", 0], ["house", 300], ["hall", 2000]] as const) {
    test(`relocation keeps every ${tier} yard at its density in cities of every size`, () => {
      for (const n of [6, 15, 40, 60]) {
        const v = city(n, commits);
        const keepOff = keepOffOf(v);
        const taken = groundTaken(v);
        const counts = v.workshops.filter((w) => !w.inForge).map((w) => ({ project: w.project, ...(({ props, dropped }) => ({ n: props.length, dropped }))(yardPlan(w, keepOff, taken)) }));
        expect({ n, thin: counts.filter((c) => c.n < MIN_PER_YARD[tier]) }).toEqual({ n, thin: [] });
        const dropped = counts.reduce((sum, c) => sum + c.dropped, 0);
        const placed = counts.reduce((sum, c) => sum + c.n, 0);
        expect({ n, tooMany: dropped > placed * LAST_RESORT[tier] }).toEqual({ n, tooMany: false });
      }
    });
  }
});
