import { spotOf, type Resource } from "../../model/pockets";
import type { Village } from "../../model/village";
import { fp, seg, solid } from "./buildings";
import { hash } from "./colors";
import { chopBlock, stonePile } from "./goods";
import { iso, type Pt } from "./iso";
import { FORGE_BODY, FORGE_YARD, keepClear } from "./layout";
import { barrel, cart, crate, woodpile, type Keep, type Prop } from "./props";
import { strokesOf, type Spot } from "./roads";
import { allPockets, sitesOf } from "./sites";

type Ctx = CanvasRenderingContext2D;

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export type CampKind = "lumber" | "mining" | "dock" | "post";

export interface Camp {
  id: string;
  kind: CampKind;
  at: Spot;
  box: Box;
  /** The way from the camp to its site, so the drop stands on that side. */
  face: Spot;
}

export interface Disc {
  id: string;
  kind: Resource;
  c: Spot;
  r: number;
}

const HALF = { x: 1.1, y: 0.85 };
const MARGIN = 0.6;
const STEP = 1;
const TRIES = 5;
/** A forest has no shore or rock: its reach is the spots its fellers stand on, plus room to swing an axe. */
const FELLING = 0.7;
/** The tangent sides first, so the camp sits beside its site rather than across the trail to it. */
const TURNS = [90, -90, 60, -60, 120, -120, 30, -30, 150, -150, 0, 180].map((d) => (d * Math.PI) / 180);

const KIND_OF: Partial<Record<Resource, CampKind>> = { forest: "lumber", quarry: "mining", lake: "dock", hunting: "post" };

export function workDiscs(village: Village): Disc[] {
  const sites = sitesOf(village);
  const discs: Disc[] = [];
  for (const p of allPockets(village)) {
    const site = sites.get(p.id);
    if (site) {
      discs.push({ id: p.id, kind: p.kind, c: site.at, r: site.reach });
    } else if (p.kind === "forest") {
      const spots = Array.from({ length: p.spots }, (_, n) => spotOf(p, n));
      const c = { x: spots.reduce((s, q) => s + q.x, 0) / spots.length, y: spots.reduce((s, q) => s + q.y, 0) / spots.length };
      discs.push({ id: p.id, kind: p.kind, c, r: Math.max(...spots.map((q) => Math.hypot(q.x - c.x, q.y - c.y))) + FELLING });
    }
  }
  return discs;
}

const boxAt = (c: Spot): Box => ({ x0: c.x - HALF.x, y0: c.y - HALF.y, x1: c.x + HALF.x, y1: c.y + HALF.y });
const gapToBox = (p: Spot, b: Box) => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1));
const overlaps = (a: Box, b: Box, pad: number) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad;

/** Sampled along the stroke: a stroke is short, and its `pad` well above the sample step. */
function strokeGap(b: Box, p: Pt, q: Pt): number {
  const steps = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 0.2));
  let best = Infinity;
  for (let k = 0; k <= steps; k++) best = Math.min(best, gapToBox({ x: p[0] + ((q[0] - p[0]) * k) / steps, y: p[1] + ((q[1] - p[1]) * k) / steps }, b));
  return best;
}

const cache = new WeakMap<ReturnType<typeof sitesOf>, Map<string, Camp>>();

export function campsOf(village: Village): Map<string, Camp> {
  const key = sitesOf(village);
  const kept = cache.get(key);
  if (kept) return kept;
  const strokes = strokesOf(village);
  const solids = [...keepClear(village), FORGE_YARD, { x0: FORGE_BODY.x, y0: FORGE_BODY.y, x1: FORGE_BODY.x + FORGE_BODY.w, y1: FORGE_BODY.y + FORGE_BODY.d }];
  const discs = workDiscs(village);
  const spots = allPockets(village)
    .filter((p) => p.kind === "forest" || p.kind === "grove")
    .flatMap((p) => Array.from({ length: p.spots }, (_, n) => spotOf(p, n)));
  const camps = new Map<string, Camp>();
  const fits = (box: Box) =>
    strokes.every(([a, b, pad]) => strokeGap(box, a, b) >= pad + 0.15) &&
    solids.every((s) => !overlaps(box, s, 0.2)) &&
    discs.every((d) => gapToBox(d.c, box) >= d.r + 0.2) &&
    [...camps.values()].every((c) => !overlaps(box, c.box, 0.3)) &&
    spots.every((s) => gapToBox(s, box) >= 0.5);
  const campAt = (disc: Disc, angle: number, extra: number): Camp => {
    const d = { x: Math.cos(angle), y: Math.sin(angle) };
    const dist = disc.r + MARGIN + Math.abs(d.x) * HALF.x + Math.abs(d.y) * HALF.y + extra;
    const at = { x: disc.c.x + d.x * dist, y: disc.c.y + d.y * dist };
    return { id: disc.id, kind: KIND_OF[disc.kind]!, at, box: boxAt(at), face: { x: -d.x, y: -d.y } };
  };
  for (const disc of discs) {
    // Gold goes to the Market, so a gold mine keeps its disc as an obstacle but raises no camp.
    if (disc.kind === "gold") continue;
    const toward = Math.atan2(-disc.c.y, -disc.c.x);
    const flip = hash(disc.id) % 2 ? -1 : 1;
    let placed: Camp | undefined;
    for (let k = 0; k < TRIES && !placed; k++) {
      placed = TURNS.map((turn) => campAt(disc, toward + turn * flip, k * STEP)).find((c) => fits(c.box));
    }
    camps.set(disc.id, placed ?? campAt(disc, toward + TURNS[0]! * flip, 0));
  }
  cache.set(key, camps);
  return camps;
}

/** Spread along the camp's face by the worker's number, so a crowd does not stack on one plank. */
export function dropOf(camp: Camp, n: number): Spot {
  const reach = Math.abs(camp.face.x) * HALF.x + Math.abs(camp.face.y) * HALF.y + 0.3;
  const side = 0.3 * ((n % 5) - 2);
  return { x: camp.at.x + camp.face.x * reach - camp.face.y * side, y: camp.at.y + camp.face.y * reach + camp.face.x * side };
}

export function withCamps(keep: Keep, village: Village): Keep {
  return { strokes: keep.strokes, bodies: [...keep.bodies, ...[...campsOf(village).values()].map((c) => c.box)] };
}

const casting = (x: number, y: number, reach: number, half: number) => ({ kind: "blob" as const, x, y, reach, half });

function leanTo(ctx: Ctx, x: number, y: number) {
  const w = 1.1;
  const d = 0.7;
  for (const [px, py, h] of [[x, y, 30], [x + w, y, 30], [x, y + d, 22], [x + w, y + d, 22]] as const) solid(ctx, px - 0.04, py - 0.04, 0, 0.08, 0.08, h, "#5a3b24");
  fp(ctx, [iso(x - 0.1, y - 0.1, 30), iso(x + w + 0.1, y - 0.1, 30), iso(x + w + 0.1, y + d + 0.15, 22), iso(x - 0.1, y + d + 0.15, 22)], "#a8844f", "rgba(40,25,10,.5)");
  ctx.strokeStyle = "rgba(60,40,20,.4)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let u = 0.2; u < w; u += 0.25) seg(ctx, iso(x + u, y - 0.1, 30), iso(x + u, y + d + 0.15, 22));
  ctx.stroke();
}

function boat(ctx: Ctx, x: number, y: number) {
  solid(ctx, x - 0.5, y - 0.16, 3, 1, 0.32, 5, "#7a5a3a");
  fp(ctx, [iso(x - 0.42, y - 0.1, 8), iso(x + 0.42, y - 0.1, 8), iso(x + 0.42, y + 0.1, 8), iso(x - 0.42, y + 0.1, 8)], "#4a3320");
}

function deck(ctx: Ctx, box: Box) {
  const x = box.x0 + 0.05;
  const y = box.y0 + 0.05;
  const w = box.x1 - box.x0 - 0.1;
  const d = box.y1 - box.y0 - 0.1;
  solid(ctx, x, y, 0, w, d, 2, "#9a7a52");
  ctx.strokeStyle = "rgba(50,30,15,.35)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let u = 0.3; u < w; u += 0.3) seg(ctx, iso(x + u, y, 2), iso(x + u, y + d, 2));
  ctx.stroke();
}

function dryingRack(ctx: Ctx, x: number, y: number) {
  const w = 0.7;
  solid(ctx, x - 0.03, y - 0.03, 0, 0.06, 0.06, 22, "#5a3b24");
  solid(ctx, x + w - 0.03, y - 0.03, 0, 0.06, 0.06, 22, "#5a3b24");
  solid(ctx, x - 0.06, y - 0.03, 22, w + 0.12, 0.06, 2, "#4a3020");
  fp(ctx, [iso(x + 0.08, y, 21), iso(x + w - 0.08, y, 21), iso(x + w - 0.12, y, 7), iso(x + w / 2, y, 5), iso(x + 0.12, y, 7)], "#a2734a", "rgba(60,35,15,.6)");
  fp(ctx, [iso(x + 0.25, y, 17), iso(x + w - 0.25, y, 17), iso(x + w / 2, y, 11)], "rgba(70,40,20,.35)");
}

function patch(ctx: Ctx, box: Box) {
  fp(ctx, [iso(box.x0 - 0.15, box.y0 - 0.15), iso(box.x1 + 0.15, box.y0 - 0.15), iso(box.x1 + 0.15, box.y1 + 0.15), iso(box.x0 - 0.15, box.y1 + 0.15)], "rgba(150,125,85,.55)");
}

/** Drawn live, like a site's rock: no canvas is allocated when the layout changes. */
export function siteCampProps(camps: Iterable<Camp>, seen: (p: Pt) => boolean): Prop[] {
  const props: Prop[] = [];
  for (const { at, box, kind } of camps) {
    if (!seen(iso(at.x, at.y))) continue;
    const put = (x: number, y: number, draw: (ctx: Ctx, x: number, y: number) => void, cast = casting(x, y, 0.3, 6)) => props.push({ depth: x + y, draw: (ctx) => draw(ctx, x, y), cast });
    props.push({ depth: box.x0 + box.y0 - 1, draw: (ctx) => patch(ctx, box), foot: box });
    if (kind === "dock") {
      props.push({ depth: box.x0 + box.y0 - 0.5, draw: (ctx) => deck(ctx, box) });
      put(at.x - 0.55, at.y - 0.2, (ctx, x, y) => crate(ctx, x, y, 2));
      put(at.x - 0.55, at.y + 0.3, (ctx, x, y) => crate(ctx, x, y, 2));
      put(at.x + 0.7, at.y - 0.35, barrel);
      put(at.x + 0.25, at.y + 0.35, boat, casting(at.x + 0.25, at.y + 0.35, 0.2, 7));
      continue;
    }
    props.push({ depth: at.x - 0.55 + at.y - 0.5, draw: (ctx) => leanTo(ctx, at.x - 1, at.y - 0.75), cast: casting(at.x - 0.45, at.y - 0.4, 0.5, 14) });
    if (kind === "lumber") {
      put(at.x + 0.55, at.y - 0.3, woodpile);
      put(at.x - 0.5, at.y + 0.45, chopBlock);
      put(at.x + 0.55, at.y + 0.45, crate);
    } else if (kind === "post") {
      put(at.x + 0.15, at.y + 0.35, dryingRack, casting(at.x + 0.5, at.y + 0.35, 0.4, 10));
      put(at.x + 0.7, at.y - 0.3, crate);
    } else {
      put(at.x + 0.55, at.y - 0.2, stonePile);
      put(at.x - 0.45, at.y + 0.45, cart);
      put(at.x + 0.7, at.y + 0.45, barrel);
    }
  }
  return props;
}
