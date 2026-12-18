import { BRAND } from "../../i18n";
import { badgesOf, tagOf, waitingByProject, type AgentWords } from "../../model/plates";
import type { SessionState } from "../../model/sessionstate";
import { contextBarOf, stateOf } from "../../model/states";
import type { Plates } from "../usePlates";
import type { Apprentice, Tier, Village, Workshop } from "../../model/village";
import { campsOf, siteCampProps, withCamps } from "./camps";
import { carryFor, type Carry } from "./carry";
import { drawLakeLife, mineMouth, siteProps } from "./siteprops";
import { fireflySites, keepOffOf, piersOf, sitesOf, spotAt } from "./sites";
import { ambientPlan, butterfliesOf, critterProps, drawBirds, drawButterflies, fireflyAt, pierProps, type Ambient } from "./ambient";
import { buildingDepth, buildingHit, colorOf, drawBuilding, fp, ROOF_LIFT, screenGlows, silhouetteOf, solid, windowGlows, type Inside } from "./buildings";
import { toScreen, type Camera, type Cover, type Size } from "./camera";
import { CloudLayer, drawCloudBodies, drawCloudShadows } from "./clouds";
import { noise, TRIBELESS } from "./colors";
import { dayGrade, lanternsLit, nightFinish, vignetteAt, type Grade, type Light } from "./daylight";
import { DESKS, screenOf } from "./desks";
import { drawForge, drawLeanTo, drawPlaque, FORGE_CHIMNEYS, forgeDepth, forgeGlows, forgeHits, forgeSilhouette, hearthGlows, leanToDepth, plaqueAt, plaqueBox, plaqueDepth, plaquePills, stationGlows } from "./forge";
import { groundFrame, type GroundBake } from "./ground";
import { iso, TH, TW, type Pt } from "./iso";
import { HALO, lamplight } from "./lamplight";
import {
  footprintOf,
  FORGE_BODY,
  forgeMembers,
  gateOf,
  type Gate,
  islandBounds,
  islandRadius,
  leanToAt,
  styleFor,
  OUTSKIRTS_HALF,
  SQUARE_HALF,
  apprenticeSpots,
} from "./layout";
import type { BuildingHit, PersonHit, Picked, PlateHit } from "./pick";
import { marketsFor } from "../../model/pockets";
import { centerOf } from "../../model/gathering";
import { clusterPlates, placeOf, type Clustered, type PlateSpot } from "./clusters";
import { drawFarFigure, drawFigure } from "./figure";
import { lookOf, phaseOf } from "./look";
import { modeOf, poseOf, type Dir } from "./pose";
import { arrange, RANK, type Box, type Plate } from "./declutter";
import { edgeArrows, type Arrow, type Insets, type Target } from "./edge";
import { clusterBox, drawArrow, drawCaption, drawCluster, drawTag, drawWorkshopPlate, NEEDS_YOU, tagBox, workshopBox, type WorkshopSign } from "./plates";
import { marketProps } from "./market";
import { campOutline, campProps, drawClearing, forgeProps, sceneryProp, yardProps, type Foot, type Prop, type Scenery } from "./props";
import { groundFeatures, postsOf, signpostsOf, type Spot } from "./roads";
import { layoutKey } from "./layoutKey";
import { OVEN, ovenMouth, plazaProps } from "./plaza";
import { chimneyMouth, drawSmoke } from "./smoke";
import { drawLevelUpLabel, drawScaffold } from "./levelup";
import { drawShadows, type Caster } from "./shadows";
import { drawMarks, markScale, type Mark, type Occluder } from "./marks";
import { drawOwnerLine, drawOwnerYard, ownerOf } from "./owner";
import { drawSurface, type Viewport } from "./surface";
import { paintGround, paintSoil, sceneryOf } from "./terrain";
import { gaitAt, walkAt, walkHeading, type Walk } from "./walks";

type Ctx = CanvasRenderingContext2D;

export interface Labels {
  square: string;
  forge: string;
  market: string;
  outskirts: string;
  subtitle: string;
  agent: AgentWords;
  counts: string;
  grove: string;
  quarry: string;
  gold: string;
  lake: string;
  hunting: string;
  road: string;
  tiers: Record<Tier, string>;
}

export interface SceneState {
  open: ReadonlyMap<string, number>;
  hover?: string;
  selected?: string;
  /** The apprentices under the pointer and in the open panel: each gets a line to its workshop's door. */
  owned?: readonly string[];
  /** Only this map draws an apprentice walking out, since the village has dropped it. */
  walks?: ReadonlyMap<string, Walk>;
  /** Settled by the canvas when the village arrived, so a state flip between messages never teleports an apprentice. */
  spots?: ReadonlyMap<string, Spot>;
  plates?: Plates;
  grown?: ReadonlyMap<string, number>;
  /** Wall-clock ms, shared by the state ladder and the pulse phase. */
  now?: number;
  /** Ambient motion stops: every figure holds one pose and nothing pulses. The state ladder still reads `now`. */
  still?: boolean;
  hoverEntrance?: boolean;
}

export interface View {
  size: Size;
  dpr: number;
  camera: Camera;
  light: Light;
  bake: GroundBake;
  clouds: CloudLayer;
  labels: Labels;
  shown?: number;
  /** In px from each screen edge. */
  insets?: Insets;
  cover?: Cover;
}

export interface Picks {
  people: PersonHit[];
  buildings: BuildingHit[];
  arrows: Arrow[];
  plates: PlateHit[];
  entrance?: Box;
  camp?: Pt[];
}

/** `parts` sit on the plate and win over its own target. */
type Tagged = Plate & { target?: Picked; parts?: { box: Box; target: Picked }[] };

export const LOD_ZOOM = 0.3;
const DETAIL_ZOOM = 0.7;

const FORGE_CROWD = "\u0000forge";

const yardKeyOf = (w: Workshop) => `${w.project}|${w.plot.x}|${w.plot.y}|${w.tier}|${w.building}`;

const butterflies = new WeakMap<Village, ReturnType<typeof butterfliesOf>>();

let scenery: { key: string; plan: Scenery[]; ambient: Ambient; keepOff: ReturnType<typeof keepOffOf>; yards: Map<string, Prop[]>; taken: Foot[]; forge?: Prop[] } | undefined;

const STARS = Array.from({ length: 170 }, (_, i) => [noise(i * 3.1 + 1), noise(i * 7.7 + 2), 0.5 + noise(i * 1.3) * 1.3] as const);

function polygon(ctx: Ctx, pts: Pt[], fill: string, stroke = "rgba(0,0,0,.28)", lw = 1) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.stroke();
}

function drawFlatGround(ctx: Ctx, village: Village, at: Viewport, lod: boolean) {
  drawSurface(ctx, village, at, lod);
  drawClearing(ctx, village.outskirts, OUTSKIRTS_HALF);
}

function drawSignpost(ctx: Ctx, at: { x: number; y: number }) {
  const [px, py] = iso(at.x, at.y);
  ctx.beginPath();
  ctx.ellipse(px + 1, py, 5, 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,.3)";
  ctx.fill();
  ctx.fillStyle = "#5a3b24";
  ctx.fillRect(px - 1.3, py - 34, 2.6, 34);
  for (const [dy, dir, color] of [
    [-30, 1, "#8a6440"],
    [-23, -1, "#7a5636"],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(px, py + dy - 3);
    ctx.lineTo(px + dir * 13, py + dy - 3);
    ctx.lineTo(px + dir * 16, py + dy);
    ctx.lineTo(px + dir * 13, py + dy + 3);
    ctx.lineTo(px, py + dy + 3);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "rgba(40,25,10,.5)";
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
}

function drawLantern(ctx: Ctx, at: { x: number; y: number }, lit: boolean) {
  const [px, py] = iso(at.x, at.y);
  ctx.beginPath();
  ctx.ellipse(px + 1, py, 5, 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,.3)";
  ctx.fill();
  ctx.fillStyle = "#5a3b24";
  ctx.fillRect(px - 1.3, py - 34, 2.6, 34);
  ctx.fillStyle = lit ? "#ffd27a" : "#d9c38e";
  ctx.fillRect(px - 3.5, py - 42, 7, 9);
  ctx.strokeStyle = "#2b2520";
  ctx.lineWidth = 1;
  ctx.strokeRect(px - 3.5, py - 42, 7, 9);
}

export const SIGN_INK = {
  boardTop: "#8a5c34",
  boardBottom: "#6b4426",
  title: "#f6e6c4",
  subtitle: "#f6e6c4",
  counts: "#f3e3c2",
  countsBg: "#7a5232",
};

const FLOWERS = ["#fff7d6", "#ffd84a", "#f29bb5", "#c6b6ff", "#ff9a6b"];

function blot(ctx: Ctx, x: number, y: number, rx: number, ry: number, fill: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
}

function drawGate(ctx: Ctx, gate: Gate) {
  const lerp = (a: Spot, b: Spot, u: number) => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
  for (const [a, b] of gate.walls) {
    const n = 7;
    for (let k = 0; k < n; k++) {
      const q = lerp(a, b, k / n);
      solid(ctx, q.x - 0.17, q.y - 0.17, 0, 0.34, 0.34, 10 + (k % 2) * 2, k % 3 ? "#9a8f7c" : "#8b806d");
    }
    for (let k = 0; k < n; k++) {
      const q = lerp(a, b, (k + 0.5) / n);
      const [hx, hy] = iso(q.x, q.y, 12);
      blot(ctx, hx, hy - 2, 5.5, 3.6, k % 2 ? "#3b7631" : "#4a8a3c");
    }
  }
  for (const q of gate.posts) {
    const [px, py] = iso(q.x, q.y);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      blot(ctx, px + Math.cos(a) * 9, py + Math.sin(a) * 4.5, 1.7, 1.3, FLOWERS[i % FLOWERS.length]!);
    }
    solid(ctx, q.x - 0.2, q.y - 0.2, 0, 0.4, 0.4, 66, "#6b4426");
    solid(ctx, q.x - 0.26, q.y - 0.26, 66, 0.52, 0.52, 5, "#5a3820");
    ctx.strokeStyle = "rgba(40,25,10,.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let v = 10; v < 62; v += 9) {
      const [x0, y0] = iso(q.x - 0.2, q.y + 0.2, v);
      const [x1, y1] = iso(q.x + 0.2, q.y + 0.2, v + 3);
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
    }
    ctx.stroke();
  }
  const [a, b] = gate.posts;
  fp(ctx, [iso(a.x, a.y, 62), iso(b.x, b.y, 62), iso(b.x, b.y, 57), iso(a.x, a.y, 57)], "#5f3d22", "rgba(30,18,8,.6)");
  fp(ctx, [iso(a.x, a.y, 62), iso(b.x, b.y, 62), iso(b.x - 0.15, b.y - 0.15, 62), iso(a.x - 0.15, a.y - 0.15, 62)], "#7a5232");
  const [cx, cy] = iso(gate.g.x, gate.g.y, 57);
  ctx.strokeStyle = "#2b2520";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (const dx of [-30, 30]) {
    ctx.moveTo(cx + dx, cy);
    ctx.lineTo(cx + dx, cy + 6);
  }
  ctx.stroke();
}

const BOARD_Z = 56;

/** Drawn at screen `scale`, not world scale, so it reads at any zoom. */
function drawWelcomeBoard(ctx: Ctx, at: Pt, labels: Labels, scale: number, hover: boolean): Box {
  ctx.save();
  ctx.translate(at[0], at[1]);
  ctx.scale(scale, scale);
  ctx.font = "800 20px Georgia, system-ui, serif";
  const tw = ctx.measureText(BRAND).width;
  ctx.font = "600 11px system-ui, sans-serif";
  const sw = ctx.measureText(labels.subtitle).width;
  const w = Math.max(tw + 34, sw + 24);
  const h = 46;
  const x = -w / 2;
  const y = 5;
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath();
  ctx.roundRect(x + 2, y + 3, w, h, 6);
  ctx.fill();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, SIGN_INK.boardTop);
  g.addColorStop(1, SIGN_INK.boardBottom);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = "rgba(40,22,10,.45)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (const yy of [y + 15, y + 31]) {
    ctx.moveTo(x + 3, yy);
    ctx.lineTo(x + w - 3, yy);
  }
  ctx.stroke();
  ctx.strokeStyle = hover ? "#f5c45e" : "#3b2414";
  ctx.lineWidth = hover ? 2.5 : 1.6;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.stroke();
  for (const nx of [x + 6, x + w - 6]) for (const ny of [y + 6, y + h - 6]) blot(ctx, nx, ny, 1.6, 1.6, "#2b2520");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = SIGN_INK.title;
  ctx.font = "800 20px Georgia, system-ui, serif";
  ctx.fillText(BRAND, 6, y + 18);
  ctx.fillStyle = "#2b2520";
  ctx.fillRect(-tw / 2 - 14, y + 15, 10, 4);
  ctx.fillRect(-tw / 2 - 12, y + 19, 6, 3);
  ctx.fillRect(-tw / 2 - 15, y + 22, 12, 2.5);
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.fillStyle = SIGN_INK.subtitle;
  ctx.fillText(labels.subtitle, 0, y + 36);
  ctx.font = "650 10.5px system-ui, sans-serif";
  const cw = ctx.measureText(labels.counts).width + 20;
  const y2 = y + h + 9;
  ctx.strokeStyle = "#2b2520";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(side * (cw / 2 - 10), y + h);
    ctx.lineTo(side * (cw / 2 - 10), y2);
  }
  ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,.3)";
  ctx.beginPath();
  ctx.roundRect(-cw / 2 + 1.5, y2 + 2, cw, 18, 4);
  ctx.fill();
  ctx.fillStyle = SIGN_INK.countsBg;
  ctx.beginPath();
  ctx.roundRect(-cw / 2, y2, cw, 18, 4);
  ctx.fill();
  ctx.strokeStyle = "#3b2414";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = SIGN_INK.counts;
  ctx.fillText(labels.counts, 0, y2 + 9.5);
  ctx.restore();
  const half = Math.max(w, cw) / 2;
  return { left: at[0] - half * scale, top: at[1] + y * scale, width: half * 2 * scale, height: (y2 + 18 - y) * scale };
}

const PULSE_MS = 1400;
/** A standing figure's outline around its feet, in world pixels. */
const FIGURE: Pt[] = [[-9, 3], [9, 3], [12, -30], [8, -54], [-8, -54], [-12, -30]];
/** Tallest dwarf's height in world pixels, crown included. */
const HEAD = 54;

function facingOf(at: Pt, target: Pt | undefined, working: boolean): Dir {
  return working && target ? (target[0] >= at[0] ? "right" : "left") : "front";
}

interface Standing {
  apprentice: Apprentice;
  spot: Spot;
  color: string;
  state: SessionState;
  walk?: Walk;
  carry?: Carry;
  /** Where the apprentice looks while it works: the pocket's centre or the scaffold's building. */
  target?: Pt;
}

function drawApprentice(ctx: Ctx, s: Standing, zoom: number, now: number, still: boolean, lamps?: number[]) {
  const at = iso(s.spot.x, s.spot.y);
  const { apprentice, walk, state } = s;
  const seconds = still ? 0 : now / 1000;
  const working = !walk && apprentice.work !== undefined && state === "working";
  const paused = walk !== undefined && walkAt(walk, now).paused;
  const carry = !walk && s.carry?.phase !== "gather" ? s.carry : undefined;
  const mining = working && !carry && /(^|\.)gold\./.test(apprentice.work!.site);
  const mode = paused
    ? { kind: "stand" as const }
    : modeOf({ state, walking: walk !== undefined, trip: walk?.trip, atWork: working ? (mining ? "run" : apprentice.work!.activity) : undefined, carry: carry?.phase });
  const phase = phaseOf(apprentice.id);
  const pose = poseOf(mode, seconds, walk ? gaitAt(walk, now) : (carry?.gait ?? 0), phase);
  const look = lookOf(apprentice.id);
  const pit = apprentice.work?.activity === "run" || apprentice.work?.activity === "git";
  if (zoom < LOD_ZOOM) {
    drawFarFigure(ctx, at, look, s.color, pose, pit, lamps);
    return;
  }
  if (state === "waiting" && !walk) {
    const pulse = still ? 0.4 : (now % PULSE_MS) / PULSE_MS;
    ctx.beginPath();
    ctx.ellipse(at[0], at[1], 11 + pulse * 14, 5.5 + pulse * 7, 0, 0, Math.PI * 2);
    ctx.strokeStyle = NEEDS_YOU;
    ctx.globalAlpha = 1 - pulse;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const dir = walk && !paused ? walkHeading(walk, now) : carry ? walkHeading(carry.track, now) : facingOf(at, s.target, working);
  drawFigure(ctx, at, { look, color: s.color, pose, dir, clock: seconds + phase * 10, target: s.target, pit, glows: lamps });
}

function drawNight(ctx: Ctx, size: Size, light: Light) {
  ctx.fillStyle = "#0e130c";
  ctx.fillRect(0, 0, size.width, size.height);
  if (light.night < 0.25) return;
  const alpha = Math.min(1, (light.night - 0.25) / 0.5);
  ctx.fillStyle = "#fffbe8";
  for (const [x, y, r] of STARS) {
    ctx.globalAlpha = alpha * 0.8;
    ctx.fillRect(x * size.width, y * size.height, r, r);
  }
  ctx.globalAlpha = alpha;
  const mx = size.width * 0.86;
  const my = size.height * 0.16;
  ctx.beginPath();
  ctx.arc(mx, my, 17, 0, Math.PI * 2);
  ctx.fillStyle = "#efecdf";
  ctx.fill();
  ctx.globalAlpha = 1;
}

function grade(ctx: Ctx, size: Size, { top, bottom }: Grade) {
  const g = ctx.createLinearGradient(0, 0, 0, size.height);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size.width, size.height);
}

export function drawVillage(ctx: Ctx, village: Village, state: SceneState, view: View): Picks {
  const { size, dpr, camera, light } = view;
  const zoom = camera.zoom;
  const lod = zoom < LOD_ZOOM;
  const radius = islandRadius(village);
  const bounds = islandBounds(radius);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawNight(ctx, size, light);

  const world = { dpr: dpr * zoom, e: dpr * (size.width / 2 - camera.x * zoom), f: dpr * (size.height / 2 - camera.y * zoom) };
  ctx.setTransform(world.dpr, 0, 0, world.dpr, world.e, world.f);
  const view0 = {
    x0: camera.x - size.width / 2 / zoom - 100,
    y0: camera.y - size.height / 2 / zoom - 100,
    x1: camera.x + size.width / 2 / zoom + 100,
    y1: camera.y + size.height / 2 / zoom + 160,
  };
  const visible = (p: Pt) => p[0] > view0.x0 && p[0] < view0.x1 && p[1] > view0.y0 && p[1] < view0.y1;

  const now = state.now ?? Date.now();
  const still = state.still ?? false;
  // With motion reduced nothing schedules frames, so wall-clock ambient life would jump on every repaint.
  const ambientMs = still ? 0 : now;
  const seconds = ambientMs / 1000;
  const frame = groundFrame(bounds);
  const key = layoutKey(village);
  if (scenery?.key !== key) {
    const roads = groundFeatures(village).roads;
    const plan = sceneryOf(village);
    const yards = village.workshops
      .filter((w) => !w.inForge)
      .map((w) => ({ ...footprintOf(w), hall: w.tier === "hall", grown: w.tier !== "cabin", key: w.plot.x * 1.7 + w.plot.y }));
    const keepOff = withCamps(keepOffOf(village), village);
    const yardsByKey = new Map<string, Prop[]>();
    const ambientOf = (blocked: Foot[]) =>
      ambientPlan({
        blocked,
        radius,
        roads,
        yards,
        burrows: plan.filter((s) => s.kind === "bush").map((s): Pt => [s.x, s.y]),
        piers: piersOf(village),
        ...fireflySites(village),
      });
    // Piers do not depend on the props, so planning them first lets the yards keep off them.
    const taken: Foot[] = plazaProps(0).flatMap((p) => (p.foot ? [p.foot] : []));
    for (const pier of ambientOf([]).piers) taken.push({ x0: Math.min(pier.x0, pier.x1), x1: Math.max(pier.x0, pier.x1), y0: Math.min(pier.y0, pier.y1), y1: Math.max(pier.y0, pier.y1) });
    const blocked = village.workshops
      .filter((w) => !w.inForge)
      .flatMap((w) => {
        const props = yardProps(w, keepOff, taken);
        yardsByKey.set(yardKeyOf(w), props);
        return props.flatMap((p) => (p.foot ? [p.foot] : []));
      });
    for (const p of marketProps(marketsFor(village.world), 0, () => true)) if (p.foot) blocked.push(p.foot);
    const ambient = ambientOf(blocked);
    scenery = { key, plan, ambient, keepOff, yards: yardsByKey, taken };
  }
  const surface = view.bake.ensure(key, (g) => paintGround(g, frame, radius, village, scenery!.plan.filter((s) => s.kind === "field")));
  const drawn = Math.min(radius, view.shown ?? radius);
  if (surface) {
    ctx.imageSmoothingQuality = "high";
    if (drawn < radius) {
      paintSoil(ctx, drawn);
      ctx.save();
      ctx.beginPath();
      [iso(-drawn, -drawn), iso(drawn, -drawn), iso(drawn, drawn), iso(-drawn, drawn)].forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.closePath();
      ctx.clip();
    }
    ctx.drawImage(surface, frame.x, frame.y, frame.width, frame.height);
  } else {
    polygon(ctx, [iso(-radius, -radius), iso(radius, -radius), iso(radius, radius), iso(-radius, radius)], "#6f9f48", "#4c7a2c", 3);
  }
  drawFlatGround(ctx, village, view0, lod);
  if (surface && drawn < radius) ctx.restore();
  // What stands on the ground not yet grown in would float over the dark; a field's fence reaches 1.5 past its middle.
  const onGrown = (p: Pt) => {
    const [a, b] = [(p[0] * 2) / TW, (p[1] * 2) / TH];
    return drawn >= radius || Math.max(Math.abs(a + b), Math.abs(b - a)) / 2 <= drawn - 1.5;
  };
  const grounded = (p: Pt) => visible(p) && onGrown(p);
  drawCloudShadows(ctx, scenery.ambient.clouds, seconds, radius, light, lod, visible);
  const worked = sitesOf(village);
  if (!lod) drawLakeLife(ctx, worked.values(), seconds, light.night, visible);

  const lit = lanternsLit(light);
  const gate = gateOf(village);
  const casters: Caster[] = [];
  const workshops = new Map(village.workshops.map((w) => [w.project, w] as const));

  type Item = { depth: number; draw: () => void; plate?: () => Tagged | undefined };
  const items: Item[] = [];
  for (const post of postsOf(village)) {
    if (!grounded(iso(post.x, post.y))) continue;
    items.push({ depth: post.x + post.y, draw: () => drawLantern(ctx, post, lit) });
    if (!lod) casters.push({ kind: "blob", x: post.x, y: post.y, reach: 0.95, half: 1.6 });
  }
  if (!lod) for (const sign of signpostsOf(village)) if (grounded(iso(sign.x, sign.y))) items.push({ depth: sign.x + sign.y, draw: () => drawSignpost(ctx, sign) });
  // The lamps are the gate's outermost parts, so the whole gate is on grown ground once they are.
  const gateUp = gate.lamps.every((lamp) => onGrown(iso(lamp.x, lamp.y)));
  if (gateUp && visible(iso(gate.g.x, gate.g.y))) items.push({ depth: gate.g.x + gate.g.y + 0.4, draw: () => drawGate(ctx, gate) });

  const buildings: BuildingHit[] = [];
  const forgeCrew = forgeMembers(village.workshops);
  const glows: { at: Pt; radius: number; haze?: false; alpha?: number; rgb?: string; squash?: number }[] = [];
  const screens: { at: Pt; rgb: string; k: number }[] = [];
  const lamps: number[] = [];
  const marks: Mark[] = [];
  const occluders: Occluder[] = [];
  const asScreen = (p: Pt) => toScreen(camera, p, size);
  /** Keyed by project, or `FORGE_CROWD` for the plaque. */
  const crowdAt = new Map<string, number>();
  const plated = new Set<string>();
  const titled = (name: string, key: string) => {
    const n = crowdAt.get(key);
    return n ? `${name} · ${n}` : name;
  };
  const clock = new Date(now);
  const waitingAt = waitingByProject(village, clock);
  const rising: { text: string; at: Pt; age: number }[] = [];
  for (const workshop of village.workshops) {
    if (workshop.inForge) continue;
    const open = state.open.get(workshop.project) ?? 0;
    const highlight = state.selected === workshop.project ? "selected" : state.hover === workshop.project ? "hover" : "none";
    const f = footprintOf(workshop);
    if (!visible(iso(f.x + f.w / 2, f.y + f.d / 2))) continue;
    const grownAt = state.grown?.get(workshop.project);
    if (grownAt !== undefined) rising.push({ text: view.labels.tiers[workshop.tier], at: iso(f.x + f.w / 2, f.y + f.d / 2, f.H + f.rh + 16), age: (now - grownAt) / 1000 });
    casters.push({ kind: "box", x: f.x, y: f.y, w: f.w, d: f.d, reach: (f.H + f.rh * 0.7) / 40 });
    items.push({
      depth: buildingDepth(workshop),
      draw: () => {
        const inside = open > 0.01 ? insideOf(village, workshop, state, clock, seconds) : undefined;
        drawBuilding(ctx, workshop, { open, lit, lod, highlight, inside });
        const depth = buildingDepth(workshop);
        occluders.push({ depth, shapes: silhouetteOf(f, styleFor(workshop), open).map((shape) => shape.map(asScreen)) });
        // Lifts, fades and vanishes with the roof it stands on.
        const [px, py] = iso(f.x + f.w * 0.22, f.y + f.d / 2, f.H + f.rh);
        if (open < 0.98) marks.push({ kind: "flag", at: asScreen([px, py - open * ROOF_LIFT]), color: colorOf(workshop), depth, alpha: 1 - open });
        if (inside) for (const { at, rgb } of screenGlows(workshop, inside.desks)) screens.push({ at, rgb, k: open });
        const hit = buildingHit(workshop, f, open);
        buildings.push({ ...hit, outline: hit.outline.map(asScreen), reach: hit.reach.map(asScreen) });
        if (lit) for (const at of windowGlows(workshop)) glows.push({ at, radius: 34 });
        if (grownAt !== undefined) drawScaffold(ctx, f, (now - grownAt) / 1000);
      },
      plate: () => {
        const [ax, ay] = asScreen(iso(f.x + f.w + 0.25, f.y + f.d + 0.25));
        const facts = state.plates?.[workshop.project];
        const sign: WorkshopSign = { name: workshop.name, color: colorOf(workshop), badges: badgesOf(facts, waitingAt.get(workshop.project) ?? 0) };
        const marked = sign.badges.length > 0;
        return {
          rank: marked ? RANK.marked : RANK.workshop,
          slides: marked,
          target: { kind: "workshop", workshop },
          box: workshopBox(ctx, sign, ax, ay),
          draw: (dy) => drawWorkshopPlate(ctx, sign, ax, ay + dy),
        };
      },
    });
    plated.add(workshop.project);
  }

  const people: PersonHit[] = [];
  const feet = new Map<string, Pt>();
  const owners = (state.owned ?? []).flatMap((id) => {
    const apprentice = village.apprentices.find((a) => a.id === id);
    const owner = apprentice && ownerOf(village, apprentice);
    return owner ? [{ id, owner }] : [];
  });
  for (const { owner } of owners) items.push({ depth: -1e6, draw: () => drawOwnerYard(ctx, owner) });
  const stand = (prop: Prop) => {
    items.push({ depth: prop.depth, draw: () => prop.draw(ctx) });
    if (prop.cast && !lod) casters.push(prop.cast);
  };
  for (const workshop of village.workshops) {
    const f = footprintOf(workshop);
    if (workshop.inForge || !visible(iso(f.x + f.w / 2, f.y + f.d / 2))) continue;
    scenery.yards.get(yardKeyOf(workshop))?.forEach(stand);
    if (lod || styleFor(workshop).kind === "hall") continue;
    const crew = village.apprentices.filter((a) => a.place === "workshop" && a.project === workshop.project).length;
    const mouth = chimneyMouth(f, f.x + f.w * 0.78, f.y + f.d * 0.3);
    items.push({ depth: buildingDepth(workshop) + 0.5, draw: () => drawSmoke(ctx, mouth, ambientMs, f.x * 0.37 + f.y * 0.11, crew > 0 ? 8 : 5, false, lit ? light.night : 0, 1 - light.night) });
  }
  plazaProps(ambientMs).forEach(stand);
  marketProps(marketsFor(village.world), ambientMs, (m) => grounded(iso(m.at.x, m.at.y))).forEach(stand);
  if (!lod) {
    const mouth = ovenMouth();
    items.push({ depth: OVEN.x + OVEN.y + OVEN.d + 0.5, draw: () => drawSmoke(ctx, mouth, ambientMs, 0.43, 7, false, lit ? light.night : 0, 1 - light.night) });
    if (lit) glows.push({ at: iso(OVEN.x + OVEN.w * 0.4, OVEN.y + OVEN.d, 5), radius: 46 });
  }
  if (forgeCrew.length > 0) {
    const open = Math.max(...forgeCrew.map((m) => state.open.get(m.project) ?? 0));
    const { x, y, w, d } = FORGE_BODY;
    const near = [iso(x, y), iso(x + w, y), iso(x, y + d), iso(x + w, y + d)];
    if (near.some(visible) || (near[0]![0] < view0.x0 && near[1]![0] > view0.x1)) {
      (scenery.forge ??= forgeProps(scenery.keepOff, scenery.taken)).forEach(stand);
      if (!lod) {
        for (const c of FORGE_CHIMNEYS) {
          const mouth = chimneyMouth(FORGE_BODY, c.x, c.y);
          items.push({ depth: forgeDepth + 0.5, draw: () => drawSmoke(ctx, mouth, ambientMs, c.y * 0.21, 9, true, lit ? light.night : 0, 1 - light.night) });
        }
      }
      casters.push({ kind: "box", x, y, w, d, reach: (FORGE_BODY.H + FORGE_BODY.rh * 0.7) / 40 });
      const today = new Date(now);
      const working = new Set(village.apprentices.filter((a) => a.place === "workshop" && stateOf(a, village, today) === "working").map((a) => a.project));
      items.push({
        depth: forgeDepth,
        draw: () => {
          drawForge(ctx, forgeCrew, { open, lit, lod, working, seconds, hover: state.hover, selected: state.selected });
          occluders.push({ depth: forgeDepth, shapes: forgeSilhouette(open).map((shape) => shape.map(asScreen)) });
          for (const hit of forgeHits(forgeCrew, open)) buildings.push({ ...hit, outline: hit.outline.map(asScreen), reach: hit.reach.map(asScreen) });
          // Open, the door and window glows hang over the cut-away walls and their haze washes the floor pale.
          if (lit && open < 0.01) for (const at of forgeGlows(forgeCrew)) glows.push({ at, radius: 40 });
          if (lit && open > 0.01) {
            for (const glow of hearthGlows) glows.push({ ...glow, haze: false });
            for (const at of stationGlows(forgeCrew, working)) glows.push({ at, radius: 36, haze: false });
          }
        },
      });
      const leanTo = leanToAt(forgeCrew.length);
      const smithing = forgeCrew.some((m) => working.has(m.project));
      items.push({ depth: leanToDepth(leanTo), draw: () => drawLeanTo(ctx, leanTo, smithing, seconds, open) });
      items.push({
        depth: plaqueDepth,
        draw: () => {},
        plate: () => {
          const anchor = asScreen(plaqueAt);
          const title = titled(view.labels.forge, FORGE_CROWD);
          const stations = forgeCrew.map((workshop) => ({ workshop, badges: badgesOf(state.plates?.[workshop.project], waitingAt.get(workshop.project) ?? 0) }));
          return {
            rank: RANK.plaque,
            slides: false,
            target: { kind: "forge" },
            parts: plaquePills(ctx, stations, title, anchor).map(({ box, workshop }) => ({ box, target: { kind: "workshop", workshop, via: "forge" } })),
            box: plaqueBox(ctx, stations, title, anchor),
            draw: (dy) => drawPlaque(ctx, stations, title, [anchor[0], anchor[1] + dy]),
          };
        },
      });
      plated.add(FORGE_CROWD);
    }
  }
  if (!lod) {
    critterProps(scenery.ambient, seconds, grounded).forEach(stand);
    pierProps(scenery.ambient, grounded).forEach(stand);
  }
  siteProps(worked.values(), visible, seconds).forEach(stand);
  siteCampProps(campsOf(village).values(), visible).forEach(stand);
  if (lit) for (const site of worked.values()) if (site.kind === "quarry" && visible(iso(site.at.x, site.at.y))) glows.push({ at: mineMouth(site), radius: 34 });
  scenery.plan.forEach((item, i) => {
    if (grounded(iso(item.x, item.y))) stand(sceneryProp(item, i));
  });
  if (grounded(iso(village.outskirts.x, village.outskirts.y))) campProps(village.outskirts, ambientMs).forEach(stand);
  const spots = apprenticeSpots(village);
  const names = { square: view.labels.square, forge: view.labels.forge, outskirts: view.labels.outskirts, market: view.labels.market, grove: view.labels.grove, quarry: view.labels.quarry, gold: view.labels.gold, lake: view.labels.lake, hunting: view.labels.hunting, road: view.labels.road };
  const plateSpots: PlateSpot[] = [];
  const folded = new Set<string>();
  const away: Target[] = [];
  const targetOf = (apprentice: Apprentice, workshop: Workshop | undefined): Pt | undefined => {
    const site = apprentice.work?.site;
    if (!site) return undefined;
    const worksite = worked.get(site);
    if (worksite) {
      const { look } = spotAt(worksite, apprentice.work!.n);
      return iso(look.x, look.y, worksite.kind === "quarry" ? 10 : 0);
    }
    const center = centerOf(site, village.world);
    if (center) return iso(center.x, center.y);
    if (!workshop) return undefined;
    const f = footprintOf(workshop);
    return iso(f.x + f.w / 2, f.y + f.d / 2, 14);
  };
  const place = (
    standing: Standing,
    tag: ReturnType<typeof tagOf>,
    bar: ReturnType<typeof contextBarOf>,
    pickable: boolean,
    workshop: Workshop | undefined,
  ) => {
    const { apprentice, spot, color } = standing;
    const p = iso(spot.x, spot.y);
    feet.set(apprentice.id, p);
    const waiting = standing.state === "waiting";
    if (waiting && pickable && !standing.walk) away.push({ id: apprentice.id, at: asScreen([p[0], p[1] - HEAD / 2]) });
    if (!visible(p)) return;
    const working = !standing.walk && apprentice.work !== undefined && standing.state === "working";
    const where = placeOf({ apprentice, workshop, at: spot, walking: standing.walk !== undefined, site: working ? apprentice.work!.site : undefined }, names);
    if (!lod) casters.push({ kind: "blob", x: spot.x, y: spot.y, reach: 0.45, half: 3.5 });
    plateSpots.push({ id: apprentice.id, place: where.key, label: where.label, kind: where.kind, waiting, x: p[0], y: p[1], color });
    const depth = spot.x + spot.y + 0.01;
    items.push({
      depth,
      draw: () => {
        drawApprentice(ctx, standing, zoom, now, still, lit ? lamps : undefined);
        const [sx, sy] = asScreen(p);
        occluders.push({ depth, shapes: [FIGURE.map(([dx, dy]): Pt => [sx + dx * zoom, sy + dy * zoom])] });
        // Up close the figure and its plate already say whose it is; the banner is for the zoomed-out village.
        if (color !== TRIBELESS && zoom < DETAIL_ZOOM) marks.push({ kind: "banner", at: asScreen([p[0], p[1] - 44]), color, depth, alpha: 1 });
        if (!pickable) return;
        people.push({ apprentice, left: sx - 14 * zoom, right: sx + 14 * zoom, top: sy - 52 * zoom, bottom: sy + 4 * zoom });
      },
      plate: () => {
        if (folded.has(apprentice.id)) return undefined;
        const [sx, sy] = asScreen([p[0], p[1] - HEAD]);
        return {
          rank: waiting ? RANK.waiting : RANK.tag,
          slides: waiting,
          target: pickable ? { kind: "apprentice", apprentice } : undefined,
          box: tagBox(ctx, tag, bar?.track, waiting, sx, sy - 6),
          draw: (dy) => drawTag(ctx, tag, bar?.track, color, waiting, sx, sy - 6 + dy),
        };
      },
    });
  };
  for (const apprentice of village.apprentices) {
    const spot = state.spots?.get(apprentice.id) ?? spots.get(apprentice.id);
    if (!spot) continue;
    const workshop: Workshop | undefined = apprentice.place === "workshop" ? workshops.get(apprentice.project) : undefined;
    const walk = state.walks?.get(apprentice.id);
    const apprenticeState = stateOf(apprentice, village, clock);
    const carry = still ? undefined : carryFor({ village, apprentice, workshop, working: apprenticeState === "working", walking: walk !== undefined, now });
    place(
      {
        apprentice,
        spot: walk ? walkAt(walk, now).at : carry && carry.phase !== "gather" ? carry.at : spot,
        color: workshop ? colorOf(workshop) : TRIBELESS,
        state: apprenticeState,
        walk,
        carry,
        target: targetOf(apprentice, workshop),
      },
      tagOf(apprentice, village, view.labels.agent),
      contextBarOf(apprentice, village),
      true,
      workshop,
    );
  }
  for (const walk of state.walks?.values() ?? []) {
    if (walk.leaving) {
      place({ apprentice: walk.apprentice, spot: walkAt(walk, now).at, color: walk.color, state: "working", walk }, tagOf(walk.apprentice, village, view.labels.agent), undefined, false, undefined);
    }
  }

  drawShadows(ctx, light.sun, casters);
  items.sort((a, b) => a.depth - b.depth);
  for (const item of items) item.draw();
  if (!lod) drawBirds(ctx, scenery.ambient, seconds, radius, light.night, visible);
  if (!lod) {
    if (!butterflies.has(village)) butterflies.set(village, butterfliesOf(village));
    drawButterflies(ctx, butterflies.get(village)!, seconds, light.night, visible);
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (light.tint !== "#ffffff") {
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = light.tint;
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.globalCompositeOperation = "source-over";
  }
  const day = dayGrade(light.night);
  // Under the clouds: they were tuned against an ungraded day.
  if (day) grade(ctx, size, day);
  // Clouds sit above the village's dusk haze, lit straight by the low sun: under the tint they turn to smoke.
  const sky = { layer: view.clouds, width: size.width, height: size.height, world: [zoom, 0, 0, zoom, world.e / dpr, world.f / dpr] as const };
  drawCloudBodies(ctx, sky, scenery.ambient.clouds, seconds, radius, light, zoom, visible);
  const finish = nightFinish(light.night);
  if (finish) grade(ctx, size, finish);
  if (lit) {
    const n = light.night;
    const bugs = lod ? [] : scenery.ambient.fireflies.map((f) => fireflyAt(f, seconds)).filter((f) => f.k >= 0.25 && visible(iso(f.x, f.y, f.z)));
    for (const f of bugs) {
      const [sx, sy] = asScreen(iso(f.x, f.y, f.z));
      ctx.fillStyle = `rgba(230,255,150,${f.k})`;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1, 1.4 * zoom), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "screen";
    const fill = (rr: number, alpha: number, rgb: string) => {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rr);
      g.addColorStop(0, `rgba(${rgb},${alpha})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(-rr, -rr, rr * 2, rr * 2);
    };
    const spot = (at: Pt, r: number, alpha: number, rgb: string, squash = 1, hazes = false) => {
      const [sx, sy] = asScreen(at);
      const haze = finish && hazes ? alpha * finish.halo : 0;
      const rr = r * zoom;
      const reach = haze > 0 ? rr * HALO : rr;
      if (sx < -reach || sy < -reach * squash || sx > size.width + reach || sy > size.height + reach * squash) return;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(1, squash);
      if (haze > 0) fill(reach, haze, rgb);
      fill(rr, alpha, rgb);
      ctx.restore();
    };
    // A lantern hazes from its ground pool only: hazing its head too washes the dense square out at close zoom.
    for (const { at, radius: r, haze, alpha, rgb, squash } of glows) spot(at, r, (alpha ?? 0.34) * n, rgb ?? "255,190,100", squash ?? 1, haze ?? true);
    for (const f of bugs) spot(iso(f.x, f.y, f.z), 12, 0.5 * f.k * n, "200,255,120");
    for (let i = 0; i < lamps.length; i += 2) {
      const sx = lamps[i]! / dpr;
      const sy = lamps[i + 1]! / dpr;
      const rr = 14 * zoom;
      if (sx < -rr || sy < -rr || sx > size.width + rr || sy > size.height + rr) continue;
      ctx.save();
      ctx.translate(sx, sy);
      fill(rr, 0.55 * n, "255,205,120");
      ctx.restore();
    }
    const { pool, head } = lamplight(n);
    for (const post of postsOf(village)) {
      spot(iso(post.x, post.y), pool.radius, pool.alpha, "255,170,90", pool.squash, true);
      spot(iso(post.x, post.y, head.z), head.radius, head.alpha, "255,190,110");
    }
    spot(iso(0, 0, 18), 70, 0.22 * n, "255,190,110", 0.55);
    ctx.globalCompositeOperation = "source-over";
  }
  if (screens.length > 0) {
    const strength = 0.35 * (0.5 + light.night * 0.6);
    const rr = 24 * zoom;
    ctx.globalCompositeOperation = "screen";
    for (const { at, rgb, k } of screens) {
      const [sx, sy] = asScreen(at);
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
      g.addColorStop(0, `rgba(${rgb},${Math.min(1, strength * k)})`);
      g.addColorStop(1, `rgba(${rgb},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(sx - rr, sy - rr, rr * 2, rr * 2);
    }
    ctx.globalCompositeOperation = "source-over";
  }
  {
    const { width, height } = size;
    const rim = ctx.createRadialGradient(width / 2, height / 2, Math.min(width, height) * 0.45, width / 2, height / 2, Math.max(width, height) * 0.78);
    rim.addColorStop(0, "rgba(10,6,3,0)");
    rim.addColorStop(1, `rgba(10,6,3,${vignetteAt(light.night)})`);
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, width, height);
  }

  drawMarks(ctx, marks, occluders, markScale(zoom));

  for (const { id, owner } of owners) {
    const from = feet.get(id);
    if (from) drawOwnerLine(ctx, asScreen(from), asScreen(iso(owner.door.x, owner.door.y)), owner.color, seconds);
  }

  const board = asScreen(iso(gate.g.x, gate.g.y, BOARD_Z));
  let entrance: Box | undefined;
  if (gateUp && board[0] > -200 && board[0] < size.width + 200 && board[1] > -200 && board[1] < size.height + 60) {
    entrance = drawWelcomeBoard(ctx, board, view.labels, Math.min(3, Math.max(0.75, 1 / zoom)) * zoom, state.hoverEntrance ?? false);
  }

  // Labels go on last, in screen pixels: one size at any zoom, and no post or roof can cover them.
  const caption = (text: string, at: Pt, rise: number) => {
    const [sx, sy] = asScreen([at[0], at[1] + rise]);
    if (sx > -100 && sx < size.width + 100 && sy > -30 && sy < size.height + 30) drawCaption(ctx, text, sx, sy);
  };
  if (!lod) {
    caption(view.labels.square, iso(SQUARE_HALF - 0.2, SQUARE_HALF - 0.2), 6);
    for (const m of marketsFor(village.world)) caption(view.labels.market, iso(m.at.x, m.at.y), -62);
    caption(view.labels.outskirts, iso(village.outskirts.x, village.outskirts.y + OUTSKIRTS_HALF + 0.3), 12);
  }
  // A crowd in a workshop's yard or at its scaffold already has that workshop's plate: it becomes a count on it.
  const crowds = clusterPlates(plateSpots, zoom)
    .flatMap((c) => (c.kind === "single" ? [] : [c]))
    .filter((crowd): crowd is Extract<Clustered, { kind: "cluster" }> => {
      for (const id of crowd.ids) folded.add(id);
      if (crowd.kind === "quiet") return false;
      const project = /^(?:yard|scaffold):(.*)$/.exec(crowd.place)?.[1];
      const key = crowd.place === "forge" || (project !== undefined && workshops.get(project)?.inForge) ? FORGE_CROWD : project;
      if (key === undefined || !plated.has(key)) return true;
      crowdAt.set(key, (crowdAt.get(key) ?? 0) + crowd.count);
      return false;
    });
  const plates: Tagged[] = [];
  for (const item of items) {
    const plate = item.plate?.();
    if (plate) plates.push(plate);
  }
  for (const crowd of crowds) {
    const [sx, sy] = asScreen([crowd.x, crowd.y - HEAD]);
    plates.push({
      rank: RANK.cluster,
      slides: true,
      target: { kind: "cluster", at: [crowd.x, crowd.y - HEAD / 2], label: crowd.label, ids: crowd.ids },
      box: clusterBox(ctx, crowd.label, crowd.colors, sx, sy - 6),
      draw: (dy) => drawCluster(ctx, crowd.label, crowd.colors, sx, sy - 6 + dy),
    });
  }
  const shown = arrange(plates);
  for (const { plate, dy } of shown) plate.draw(dy);
  for (const { text, at, age } of rising) drawLevelUpLabel(ctx, text, asScreen(at), age);

  const arrows = edgeArrows(away, size, view.insets, view.cover);
  for (const arrow of arrows) drawArrow(ctx, arrow, now, still);

  const hits = shown.flatMap(({ plate, dy }) => [
    ...(plate.target ? [{ ...plate.box, top: plate.box.top + dy, target: plate.target }] : []),
    ...(plate.parts ?? []).map((part) => ({ ...part.box, top: part.box.top + dy, target: part.target })),
  ]);
  const camp = visible(iso(village.outskirts.x, village.outskirts.y)) ? campOutline(village.outskirts).map(asScreen) : undefined;
  return { people, buildings, arrows, plates: hits, entrance, camp };
}

/** Seats go in id order, so a newcomer never takes a desk someone is already at. */
function insideOf(village: Village, workshop: Workshop, state: SceneState, clock: Date, seconds: number): Inside {
  const seated = village.apprentices
    .filter((a) => a.place === "workshop" && a.project === workshop.project)
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, DESKS);
  return {
    desks: seated.map((a) => screenOf(stateOf(a, village, clock))),
    board: state.plates?.[workshop.project]?.board ?? [],
    seconds,
  };
}
