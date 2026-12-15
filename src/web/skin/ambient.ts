import type { Pocket } from "../../model/pockets";
import type { Village } from "../../model/village";
import { ellipse, seg, solid } from "./buildings";
import { lerp, noise } from "./colors";
import { iso, type Pt } from "./iso";
import { footprintOf } from "./layout";
import type { Prop } from "./props";

type Ctx = CanvasRenderingContext2D;
type Box = { x0: number; y0: number; x1: number; y1: number };
type Road = readonly [Pt, Pt];

/** Wind in tiles per second: slow enough that a cloud shadow reads as drift, not as a blink. */
const WIND: Pt = [0.34, 0.14];
/** Clouds start and end this far past the rim, where the fade has already hidden them. */
const CLOUD_MARGIN = 14;
const CLOUD_FADE = 9;
const BIRD_FADE = 160;

export interface Cloud {
  x: number;
  y: number;
  scale: number;
  seed: number;
}

export interface Flock {
  seed: number;
  speed: number;
  baseline: number;
  size: number;
}

export type CritterKind = "hen" | "dog" | "rabbit";

export interface Critter {
  kind: CritterKind;
  hx: number;
  hy: number;
  reach: number;
  seed: number;
  color: string;
}

export interface Pier {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  long: boolean;
}

export interface Ambient {
  clouds: Cloud[];
  flocks: Flock[];
  critters: Critter[];
  piers: Pier[];
}

export interface AmbientInput {
  radius: number;
  roads: readonly Road[];
  clear: readonly Box[];
  yards: readonly { x: number; y: number; w: number; d: number; hall: boolean; grown: boolean; key: number }[];
  burrows: readonly Pt[];
  ponds: readonly Pocket[];
  overflowPond: Pocket;
  /** Ground props cover, so a home never lands under a barrel or a cart. */
  blocked?: readonly Box[];
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

export const nearRoad = (p: Pt, roads: readonly Road[], pad: number) => roads.some(([a, b]) => distToSegment(p, a, b) < pad);
const inside = (p: Pt, b: Box) => p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1;

const DIRECTIONS: readonly Pt[] = [[0, 1], [-1, 0], [0, -1]];
const PIER_HALF = 0.25;
/** The pond is about 0.8 tile across, so a pier starts inside it and ends past the shore. */
const POND_RADIUS = 0.8;
const PIER_CLEARANCE = 0.7;

/** A pier over a lane would be walked through, so only the dry part is held off roads; the rest is water. */
export function pierFor(pond: Pocket, long: boolean, roads: readonly Road[], clear: readonly Box[]): Pier | undefined {
  const k = long ? 1.5 : 1;
  const { x, y } = pond.at;
  for (const [dx, dy] of DIRECTIONS) {
    const start = 0.35 * k;
    const end = 1.5 * k;
    const all: Pt[] = [];
    for (let d = start; d <= end + 0.01; d += 0.2) {
      all.push([x + dx * d, y + dy * d], [x + dx * d + dy * PIER_HALF, y + dy * d + dx * PIER_HALF], [x + dx * d - dy * PIER_HALF, y + dy * d - dx * PIER_HALF]);
    }
    const dry = all.filter((p) => Math.hypot(p[0] - x, p[1] - y) >= POND_RADIUS * k);
    if (dry.some((p) => nearRoad(p, roads, PIER_CLEARANCE)) || all.some((p) => clear.some((b) => inside(p, b)))) continue;
    const a: Pt = [x + dx * start, y + dy * start];
    const b: Pt = [x + dx * end, y + dy * end];
    return {
      x0: Math.min(a[0], b[0]) - Math.abs(dy) * PIER_HALF,
      x1: Math.max(a[0], b[0]) + Math.abs(dy) * PIER_HALF,
      y0: Math.min(a[1], b[1]) - Math.abs(dx) * PIER_HALF,
      y1: Math.max(a[1], b[1]) + Math.abs(dx) * PIER_HALF,
      long,
    };
  }
  return undefined;
}

const HEN_COLORS = ["#f4efe4", "#c98a4a"];
const HOME_PAD = 0.9;
/** A hen pecks at its home, so the home keeps a hand of clear ground from any prop. */
const PROP_MARGIN = 0.15;

export function ambientPlan(input: AmbientInput): Ambient {
  const { radius, roads, clear } = input;
  const count = Math.min(12, 5 + Math.floor(radius / 12));
  const clouds = Array.from({ length: count }, (_, i): Cloud => {
    const reach = radius + CLOUD_MARGIN;
    return { x: (noise(i * 3.7 + 1) * 2 - 1) * reach, y: (noise(i * 5.3 + 2) * 2 - 1) * reach, scale: 0.7 + noise(i * 2.9 + 3) * 0.9, seed: i };
  });
  const flocks = Array.from({ length: 3 }, (_, i): Flock => ({
    seed: i,
    speed: (noise(i * 4.1 + 5) < 0.5 ? -1 : 1) * (55 + noise(i * 6.7 + 6) * 25),
    baseline: (noise(i * 8.3 + 7) * 2 - 1) * radius * 14,
    size: 3 + Math.floor(noise(i * 1.9 + 8) * 3),
  }));

  const critters: Critter[] = [];
  let dog = false;
  const free = (p: Pt) => !nearRoad(p, roads, 0.6 + HOME_PAD * 0.7) && !input.blocked?.some((b) => inside(p, { x0: b.x0 - PROP_MARGIN, y0: b.y0 - PROP_MARGIN, x1: b.x1 + PROP_MARGIN, y1: b.y1 + PROP_MARGIN }));
  for (const yard of input.yards) {
    const home: Pt = [yard.x + yard.w + 1.9, yard.y + yard.d * 0.5];
    if (!free(home)) continue;
    if (yard.grown && noise(yard.key * 1.3 + 4) < 0.55) {
      for (let i = 0; i < 2; i++) critters.push({ kind: "hen", hx: home[0], hy: home[1], reach: 0.6, seed: yard.key * 2 + i, color: HEN_COLORS[i]! });
    }
    const kennel: Pt = [home[0] - 0.3, home[1] + 0.8];
    if (!dog && yard.hall && free(kennel)) {
      dog = true;
      critters.push({ kind: "dog", hx: kennel[0], hy: kennel[1], reach: 1.1, seed: yard.key, color: "#8a5a2e" });
    }
  }
  input.burrows.slice(0, 6).forEach(([x, y], i) => critters.push({ kind: "rabbit", hx: x + 0.7, hy: y + 0.5, reach: 0.9, seed: 50 + i, color: i % 2 ? "#a79a86" : "#8b7c68" }));

  const piers: Pier[] = [];
  for (const pond of input.ponds) {
    const pier = pierFor(pond, false, roads, clear);
    if (pier) piers.push(pier);
  }
  const far = pierFor(input.overflowPond, true, roads, clear);
  if (far) piers.push(far);

  return { clouds, flocks, critters, piers };
}

const wrap = (v: number, lo: number, hi: number) => lo + ((((v - lo) % (hi - lo)) + (hi - lo)) % (hi - lo));

/** Where a cloud is at second `t` and how much of it shows: it fades over the rim rather than popping. */
export function cloudAt(cloud: Cloud, t: number, radius: number): { x: number; y: number; alpha: number } {
  const reach = radius + CLOUD_MARGIN;
  const x = wrap(cloud.x + WIND[0] * t, -reach, reach);
  const y = wrap(cloud.y + WIND[1] * t, -reach, reach);
  const edge = Math.min(reach - Math.abs(x), reach - Math.abs(y));
  return { x, y, alpha: Math.max(0, Math.min(1, edge / CLOUD_FADE)) };
}

export function visibleClouds(clouds: readonly Cloud[], lod: boolean): Cloud[] {
  return lod ? clouds.filter((_, i) => i % 2 === 0) : [...clouds];
}

const SHADOW_RADIUS = 210;
const CLOUD_ALTITUDE = 190;

export function drawCloudShadows(ctx: Ctx, plan: Ambient, t: number, radius: number, night: number, lod: boolean, seen: (p: Pt) => boolean) {
  const strength = 0.17 * (1 - night);
  if (strength < 0.01) return;
  for (const cloud of visibleClouds(plan.clouds, lod)) {
    const at = cloudAt(cloud, t, radius);
    const [px, py] = iso(at.x, at.y);
    if (!seen([px, py])) continue;
    const r = SHADOW_RADIUS * cloud.scale;
    const a = strength * at.alpha;
    ctx.save();
    ctx.translate(px, py);
    ctx.scale(1, 0.5);
    const g = ctx.createRadialGradient(0, 0, 10, 0, 0, r);
    g.addColorStop(0, `rgba(20,30,25,${a})`);
    g.addColorStop(0.6, `rgba(20,30,25,${a * 0.6})`);
    g.addColorStop(1, "rgba(20,30,25,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function drawClouds(ctx: Ctx, plan: Ambient, t: number, radius: number, night: number, lod: boolean, seen: (p: Pt) => boolean) {
  const strength = 0.34 * (1 - night);
  if (strength < 0.02) return;
  for (const cloud of visibleClouds(plan.clouds, lod)) {
    const at = cloudAt(cloud, t, radius);
    const [px, py] = iso(at.x, at.y);
    const top = py - CLOUD_ALTITUDE * cloud.scale;
    if (!seen([px, top])) continue;
    ctx.globalAlpha = strength * at.alpha;
    for (let i = 0; i < 5; i++) {
      const dx = (noise(cloud.seed * 9 + i) - 0.5) * 120 * cloud.scale;
      const dy = (noise(cloud.seed * 7 + i + 11) - 0.5) * 22 * cloud.scale;
      const rx = (38 + noise(cloud.seed * 5 + i + 3) * 30) * cloud.scale;
      ellipse(ctx, px + dx, top + dy + 5, rx * 1.04, rx * 0.32, "rgba(150,170,190,1)");
      ellipse(ctx, px + dx, top + dy, rx, rx * 0.3, "#ffffff");
    }
  }
  ctx.globalAlpha = 1;
}

export function flockAt(flock: Flock, t: number, radius: number): { x: number; y: number; alpha: number } {
  const span = (radius * 64 + 200) * 2;
  const lo = -span / 2;
  const x = wrap(flock.seed * 311 + flock.speed * t, lo, lo + span);
  const alpha = Math.max(0, Math.min(1, Math.min(x - lo, lo + span - x) / BIRD_FADE));
  return { x, y: flock.baseline + Math.sin(t * 0.2 + flock.seed * 2.3) * 14, alpha };
}

export function drawBirds(ctx: Ctx, plan: Ambient, t: number, radius: number, night: number, seen: (p: Pt) => boolean) {
  if (night > 0.6) return;
  ctx.strokeStyle = "rgba(35,30,28,.75)";
  ctx.lineWidth = 1.3;
  for (const flock of plan.flocks) {
    const at = flockAt(flock, t, radius);
    if (!seen([at.x, at.y])) continue;
    const lead = Math.sign(flock.speed);
    ctx.globalAlpha = at.alpha * (1 - night / 0.6);
    ctx.beginPath();
    for (let i = 0; i < flock.size; i++) {
      const x = at.x - lead * i * 14;
      const y = at.y + (i % 2 ? 8 : -4) * Math.ceil(i / 2) * 0.8;
      const flap = Math.sin(t * 9 + flock.seed * 2 + i) * 3;
      ctx.moveTo(x - 5, y - flap);
      ctx.quadraticCurveTo(x - 2, y - 2, x, y);
      ctx.quadraticCurveTo(x + 2, y - 2, x + 5, y - flap);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

const smooth = (u: number) => u * u * (3 - 2 * u);

const SEGMENT: Record<CritterKind, number> = { hen: 6, dog: 5, rabbit: 4 };
const MOVING = 0.5;

/** A walk that is a pure function of time: home, then a seeded target per segment, so no frame keeps state. */
export function critterAt(c: Critter, t: number): { x: number; y: number; face: 1 | -1; moving: boolean } {
  const length = SEGMENT[c.kind];
  const n = Math.floor(t / length);
  const u = (t / length) % 1;
  const target = (k: number): Pt => {
    const angle = noise(c.seed * 7.7 + k * 1.31) * Math.PI * 2;
    const r = Math.sqrt(noise(c.seed * 3.3 + k * 2.17 + 5)) * c.reach;
    return [c.hx + Math.cos(angle) * r, c.hy + Math.sin(angle) * r];
  };
  const from = target(n - 1);
  const to = target(n);
  const k = u < MOVING ? smooth(u / MOVING) : 1;
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  return { x: lerp(from[0], to[0], k), y: lerp(from[1], to[1], k), face: dx - dy >= 0 ? 1 : -1, moving: u < MOVING && Math.hypot(dx, dy) > 0.04 };
}

function drawCritter(ctx: Ctx, c: Critter, t: number) {
  const at = critterAt(c, t);
  const [px, py] = iso(at.x, at.y);
  const dog = c.kind === "dog";
  ellipse(ctx, px + 1, py, dog ? 7 : c.kind === "hen" ? 4 : 3.4, dog ? 2.4 : 1.6, "rgba(20,12,6,.3)");
  ctx.save();
  ctx.translate(px, py);
  ctx.scale(at.face, 1);
  ctx.lineWidth = 0.6;
  if (c.kind === "hen") {
    const peck = !at.moving && Math.sin(t * 5 + c.seed) > 0.6;
    ctx.fillStyle = c.color;
    ctx.strokeStyle = "rgba(0,0,0,.35)";
    ctx.beginPath();
    ctx.ellipse(0, -4, 4, 3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(3.4, peck ? -3 : -7, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#d83a2a";
    ctx.fillRect(3, peck ? -5.4 : -9.4, 1.4, 1.4);
    ctx.fillStyle = "#e8a12a";
    ctx.fillRect(5, peck ? -3 : -7, 1.6, 0.9);
    ctx.strokeStyle = "#d08a2a";
    ctx.beginPath();
    ctx.moveTo(-1, -1.2);
    ctx.lineTo(-1, 0);
    ctx.moveTo(1, -1.2);
    ctx.lineTo(1, 0);
    ctx.stroke();
  } else if (dog) {
    const wag = Math.sin(t * 14) * 0.5;
    const leg = at.moving ? Math.sin(t * 14) * 1.5 : 0;
    ctx.fillStyle = c.color;
    ctx.strokeStyle = "rgba(0,0,0,.35)";
    ctx.beginPath();
    ctx.roundRect(-6, -8, 11, 5, 2.5);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "#6b4424";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-4, -3.5);
    ctx.lineTo(-4 + leg, 0);
    ctx.moveTo(3, -3.5);
    ctx.lineTo(3 - leg, 0);
    ctx.moveTo(-6, -7);
    ctx.lineTo(-9, -10 + wag * 3);
    ctx.stroke();
    ctx.fillStyle = c.color;
    ctx.beginPath();
    ctx.arc(6, -9, 2.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#5a3a1e";
    ctx.fillRect(4.6, -12, 1.6, 2.6);
    ctx.fillStyle = "#1a1a1a";
    ctx.fillRect(8.2, -9.3, 1.2, 1.2);
  } else {
    const hop = at.moving ? Math.abs(Math.sin(t * 9 + c.seed)) * 3 : 0;
    ctx.translate(0, -hop);
    ctx.fillStyle = c.color;
    ctx.strokeStyle = "rgba(0,0,0,.3)";
    ctx.beginPath();
    ctx.ellipse(0, -3.4, 3.6, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(3.2, -5, 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(2.4, -9, 1, 3.4);
    ctx.fillRect(3.8, -8.6, 1, 3);
    ctx.fillStyle = "#f4efe4";
    ctx.beginPath();
    ctx.arc(-3.6, -4, 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function critterProps(plan: Ambient, t: number, seen: (p: Pt) => boolean): Prop[] {
  const props: Prop[] = [];
  for (const critter of plan.critters) {
    const at = critterAt(critter, t);
    if (!seen(iso(at.x, at.y))) continue;
    props.push({ depth: at.x + at.y, draw: (ctx) => drawCritter(ctx, critter, t) });
  }
  return props;
}

function drawPier(ctx: Ctx, pier: Pier) {
  const { x0, x1, y0, y1 } = pier;
  solid(ctx, x0, y0, 0, x1 - x0, y1 - y0, 3, "#8a6440");
  ctx.strokeStyle = "rgba(50,30,15,.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  if (x1 - x0 > y1 - y0) for (let x = x0 + 0.18; x < x1; x += 0.18) seg(ctx, iso(x, y0, 3), iso(x, y1, 3));
  else for (let y = y0 + 0.18; y < y1; y += 0.18) seg(ctx, iso(x0, y, 3), iso(x1, y, 3));
  ctx.stroke();
  const posts: Pt[] = [[x0, y0], [x1 - 0.1, y0], [x0, y1 - 0.1], [x1 - 0.1, y1 - 0.1]];
  for (const [px, py] of posts.slice(0, pier.long ? 4 : 2)) solid(ctx, px, py, 0, 0.1, 0.1, pier.long ? 9 : 7, "#5a3b24");
}

export function pierProps(plan: Ambient, seen: (p: Pt) => boolean): Prop[] {
  return plan.piers.filter((p) => seen(iso((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2))).map((pier) => ({ depth: pier.x0 + pier.y0 + 0.2, draw: (ctx) => drawPier(ctx, pier) }));
}

export interface Butterfly {
  x: number;
  y: number;
  phase: number;
  color: string;
}

const BUTTERFLY_COLORS = ["#fff4c2", "#f6b4d8", "#ffd36b"];

export function butterfliesOf(village: Village): Butterfly[] {
  return village.workshops
    .filter((w) => !w.inForge && w.tier !== "cabin")
    .flatMap((w) => {
      const f = footprintOf(w);
      return [-1, 1].map((side, i) => {
        const seed = w.plot.x * 3.7 + w.plot.y * 1.3 + i;
        return { x: w.plot.x + side, y: f.y + f.d + 0.6, phase: noise(seed) * 6, color: BUTTERFLY_COLORS[i + Math.floor(noise(seed + 9) * 2)]! };
      });
    });
}

export function drawButterflies(ctx: Ctx, bugs: readonly Butterfly[], t: number, night: number, seen: (p: Pt) => boolean) {
  if (night >= 0.5) return;
  for (const b of bugs) {
    const p = iso(b.x + Math.sin(t * 0.7 + b.phase) * 1.2, b.y + Math.cos(t * 0.5 + b.phase * 1.3) * 0.7, 14 + Math.sin(t * 2 + b.phase) * 5);
    if (!seen(p)) continue;
    const flap = Math.abs(Math.sin(t * 16 + b.phase)) * 3;
    ctx.fillStyle = b.color;
    ctx.beginPath();
    ctx.ellipse(p[0] - 1.4, p[1], 1.8, flap * 0.6 + 0.4, -0.5, 0, Math.PI * 2);
    ctx.ellipse(p[0] + 1.4, p[1], 1.8, flap * 0.6 + 0.4, 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
}
