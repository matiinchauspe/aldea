import { badgesOf, tagOf } from "../../model/plates";
import type { SessionState } from "../../model/sessionstate";
import { contextBarOf, stateOf } from "../../model/states";
import type { Plates } from "../usePlates";
import type { Apprentice, Village, Workshop } from "../../model/village";
import { buildingDepth, colorOf, drawBuilding, outlineOf, windowGlows } from "./buildings";
import { toScreen, type Camera, type Size } from "./camera";
import { noise } from "./colors";
import { lanternsLit, type Light } from "./daylight";
import { drawForge, drawPlaque, forgeDepth, forgeGlows, forgeHits, plaqueAt, plaqueBox, plaqueDepth } from "./forge";
import { groundFrame, type GroundBake } from "./ground";
import { iso, type Pt } from "./iso";
import {
  entrance,
  FORGE_YARD,
  footprintOf,
  FORGE_BODY,
  forgeMembers,
  islandBounds,
  islandRadius,
  keepClear,
  lanterns,
  OUTSKIRTS_HALF,
  SQUARE_HALF,
  apprenticeSpots,
} from "./layout";
import type { BuildingHit, PersonHit } from "./pick";
import { MARKET, overflowFor, pocketsFor } from "../../model/pockets";
import { centerOf } from "../../model/gathering";
import { clusterPlates, placeOf, type PlateSpot } from "./clusters";
import { drawFarFigure, drawFigure } from "./figure";
import { lookOf, phaseOf } from "./look";
import { modeOf, poseOf, type Dir } from "./pose";
import { arrange, RANK, type Box, type Plate } from "./declutter";
import { edgeArrows, type Arrow, type Target } from "./edge";
import { clusterBox, drawArrow, drawCluster, drawTag, drawWorkshopPlate, NEEDS_YOU, PLACE_LABEL, tagBox, workshopBox } from "./plates";
import { campProps, drawClearing, forgeProps, sceneryPlan, sceneryProp, yardProps, type Prop, type Scenery } from "./props";
import { roadsOf, type Spot } from "./roads";
import { paintGround } from "./terrain";
import { gaitAt, walkAt, walkHeading, type Walk } from "./walks";

type Ctx = CanvasRenderingContext2D;

export interface Labels {
  square: string;
  forge: string;
  market: string;
  outskirts: string;
  subtitle: string;
  unlabelled: string;
  counts: string;
  grove: string;
  quarry: string;
  lake: string;
  road: string;
}

export interface SceneState {
  open: ReadonlyMap<string, number>;
  hover?: string;
  selected?: string;
  /** Only this map draws an apprentice walking out, since the village has dropped it. */
  walks?: ReadonlyMap<string, Walk>;
  /** Settled by the canvas when the village arrived, so a state flip between messages never teleports an apprentice. */
  spots?: ReadonlyMap<string, Spot>;
  plates?: Plates;
  /** Wall-clock ms, shared by the state ladder and the pulse phase. */
  now?: number;
  /** Ambient motion stops: every figure holds one pose and nothing pulses. The state ladder still reads `now`. */
  still?: boolean;
}

export interface View {
  size: Size;
  dpr: number;
  camera: Camera;
  light: Light;
  bake: GroundBake;
  labels: Labels;
}

export interface Picks {
  people: PersonHit[];
  buildings: BuildingHit[];
  /** Waiting apprentices off the screen, as the arrows drawn for them. */
  arrows: Arrow[];
  /** Every plate that was drawn, in screen pixels. */
  plates: Box[];
}

const LOD_ZOOM = 0.3;

let scenery: { key: string; plan: Scenery[] } | undefined;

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

function label(ctx: Ctx, text: string, cx: number, top: number, bg: string, fg: string, fontPx: number) {
  ctx.font = `600 ${fontPx}px system-ui, sans-serif`;
  const width = ctx.measureText(text).width + 12;
  const height = fontPx + 7;
  ctx.beginPath();
  ctx.roundRect(cx - width / 2, top, width, height, height / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, top + height / 2 + 0.5);
}

/** Lanes are straight-sample polylines; curving through midpoints hides the facets. */
function trace(ctx: Ctx, line: readonly Spot[]) {
  const pts = line.map((p) => iso(p.x, p.y));
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i]!;
    const [nx, ny] = pts[i + 1]!;
    ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2);
  }
  const last = pts[pts.length - 1]!;
  ctx.lineTo(last[0], last[1]);
}

function road(ctx: Ctx, line: readonly Spot[], width: number, fill: string, verge = width * 0.7) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  trace(ctx, line);
  ctx.strokeStyle = "rgba(95,90,45,.12)";
  ctx.lineWidth = width + verge;
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = width;
  ctx.stroke();
}

function paving(ctx: Ctx, x0: number, y0: number, x1: number, y1: number) {
  ctx.strokeStyle = "rgba(60,50,38,.25)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = Math.ceil(x0) + 0.5; k < x1; k += 0.5) {
    const p = iso(k, y0);
    const q = iso(k, y1);
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
  }
  for (let k = Math.ceil(y0) + 0.5; k < y1; k += 0.5) {
    const p = iso(x0, k);
    const q = iso(x1, k);
    ctx.moveTo(p[0], p[1]);
    ctx.lineTo(q[0], q[1]);
  }
  ctx.stroke();
}

function drawFlatGround(ctx: Ctx, village: Village, lod: boolean) {
  const roads = roadsOf(village);
  for (const [a, b] of roads.trails) road(ctx, [a, b], 6, "rgba(178,150,104,.55)", 6);
  for (const lane of roads.lanes) road(ctx, lane, 17, "#bfa06a");
  for (const lane of roads.lanes) {
    ctx.lineCap = "round";
    trace(ctx, lane);
    ctx.strokeStyle = "rgba(225,205,160,.28)";
    ctx.lineWidth = 8;
    ctx.stroke();
  }
  for (const [a, b] of roads.footpaths) road(ctx, [a, b], 9, "#c4a877", 6);
  road(ctx, roads.avenue, 41, "#6d665a", 14);
  road(ctx, roads.avenue, 34, "#9a9284", 0);
  if (!lod) {
    ctx.strokeStyle = "rgba(60,50,38,.3)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < roads.avenue.length; i++) {
      const a = roads.avenue[i - 1]!;
      const b = roads.avenue[i]!;
      const steps = Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / 0.6);
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const [px, py] = iso(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
        ctx.moveTo(px - 14, py - 3.5);
        ctx.lineTo(px + 14, py + 3.5);
      }
    }
    ctx.stroke();
  }

  polygon(
    ctx,
    [iso(-SQUARE_HALF - 0.25, -SQUARE_HALF - 0.25), iso(SQUARE_HALF + 0.25, -SQUARE_HALF - 0.25), iso(SQUARE_HALF + 0.25, SQUARE_HALF + 0.25), iso(-SQUARE_HALF - 0.25, SQUARE_HALF + 0.25)],
    "#7d7262",
  );
  polygon(ctx, [iso(-SQUARE_HALF, -SQUARE_HALF), iso(SQUARE_HALF, -SQUARE_HALF), iso(SQUARE_HALF, SQUARE_HALF), iso(-SQUARE_HALF, SQUARE_HALF)], "#a39a88");
  if (!lod) {
    ctx.strokeStyle = "rgba(60,50,38,.25)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = -SQUARE_HALF + 0.5; k < SQUARE_HALF; k += 0.5) {
      const p = iso(k, -SQUARE_HALF);
      const q = iso(k, SQUARE_HALF);
      ctx.moveTo(p[0], p[1]);
      ctx.lineTo(q[0], q[1]);
      const r = iso(-SQUARE_HALF, k);
      const s = iso(SQUARE_HALF, k);
      ctx.moveTo(r[0], r[1]);
      ctx.lineTo(s[0], s[1]);
    }
    ctx.stroke();
  }
  if (village.workshops.some((w) => w.inForge)) {
    const { x0, x1, y0, y1 } = FORGE_YARD;
    polygon(ctx, [iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)], "#8f8574");
    if (!lod) paving(ctx, x0, y0, x1, y1);
  }

  drawClearing(ctx, village.outskirts, OUTSKIRTS_HALF);
}

function drawMarket(ctx: Ctx) {
  const [mx, my] = iso(MARKET.x, MARKET.y);
  ctx.beginPath();
  ctx.ellipse(mx, my, 34, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,.2)";
  ctx.fill();
  ctx.fillStyle = "#7a5232";
  for (const sx of [-24, 24]) ctx.fillRect(mx + sx - 2, my - 34, 4, 34);
  ctx.fillStyle = "#a07a4b";
  ctx.fillRect(mx - 24, my - 14, 48, 8);
  const stripes = 6;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 ? "#f3ead9" : "#c0392b";
    ctx.beginPath();
    ctx.moveTo(mx - 30 + (i * 60) / stripes, my - 44);
    ctx.lineTo(mx - 30 + ((i + 1) * 60) / stripes, my - 44);
    ctx.lineTo(mx - 27 + ((i + 1) * 54) / stripes, my - 32);
    ctx.lineTo(mx - 27 + (i * 54) / stripes, my - 32);
    ctx.closePath();
    ctx.fill();
  }
}

function drawFountain(ctx: Ctx) {
  const [fx, fy] = iso(0, 0);
  ctx.beginPath();
  ctx.ellipse(fx, fy, 30, 15, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#8d8470";
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(fx, fy - 2, 24, 11, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#6fb4d8";
  ctx.fill();
  ctx.fillStyle = "#cfeaf6";
  ctx.fillRect(fx - 2, fy - 18, 4, 16);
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

function drawSign(ctx: Ctx, gate: { x: number; y: number }, labels: Labels, scale: number) {
  const [gx, gy] = iso(gate.x, gate.y);
  ctx.save();
  ctx.translate(gx, gy);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#5a3b24";
  for (const sx of [-48, 40]) ctx.fillRect(sx, -58, 8, 58);
  const w = 112;
  const h = 46;
  const y = -56;
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath();
  ctx.roundRect(-w / 2 + 2, y + 3, w, h, 6);
  ctx.fill();
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, SIGN_INK.boardTop);
  g.addColorStop(1, SIGN_INK.boardBottom);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(-w / 2, y, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = "#3b2414";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = SIGN_INK.title;
  ctx.font = "800 20px Georgia, system-ui, serif";
  ctx.fillText("Aldea", 0, y + 18);
  ctx.fillStyle = SIGN_INK.subtitle;
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.fillText(labels.subtitle, 0, y + 36);
  ctx.font = "650 10.5px system-ui, sans-serif";
  const cw = ctx.measureText(labels.counts).width + 20;
  const cy = y + h + 8;
  ctx.fillStyle = SIGN_INK.countsBg;
  ctx.beginPath();
  ctx.roundRect(-cw / 2, cy, cw, 18, 4);
  ctx.fill();
  ctx.strokeStyle = "#3b2414";
  ctx.stroke();
  ctx.fillStyle = SIGN_INK.counts;
  ctx.fillText(labels.counts, 0, cy + 9.5);
  ctx.restore();
}

const PULSE_MS = 1400;
/** A standing figure's height in world pixels, so a tag sits just above the head. */
const HEAD = 60;

function facingOf(at: Pt, target: Pt | undefined, working: boolean): Dir {
  return working && target ? (target[0] >= at[0] ? "right" : "left") : "front";
}

interface Standing {
  apprentice: Apprentice;
  spot: Spot;
  color: string;
  state: SessionState;
  walk?: Walk;
  /** Where the apprentice looks while it works: the pocket's centre or the scaffold's building. */
  target?: Pt;
}

function drawApprentice(ctx: Ctx, s: Standing, zoom: number, now: number, still: boolean) {
  const at = iso(s.spot.x, s.spot.y);
  const { apprentice, walk, state } = s;
  const seconds = still ? 0 : now / 1000;
  const working = !walk && apprentice.work !== undefined && state === "working";
  const mode = modeOf({ state, walking: walk !== undefined, trip: walk?.trip, atWork: working ? apprentice.work!.activity : undefined });
  const phase = phaseOf(apprentice.id);
  const pose = poseOf(mode, seconds, walk ? gaitAt(walk, now) : 0, phase);
  const look = lookOf(apprentice.id);
  if (zoom < LOD_ZOOM) {
    drawFarFigure(ctx, at, look, s.color, pose);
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
  const dir = walk ? walkHeading(walk, now) : facingOf(at, s.target, working);
  drawFigure(ctx, at, { look, color: s.color, pose, dir, clock: seconds + phase * 10, target: s.target });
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

  const frame = groundFrame(bounds);
  const key = `${radius}|${village.rings}|${village.workshops.map((w) => `${w.plot.x.toFixed(2)},${w.plot.y.toFixed(2)},${w.tier}`).join(";")}|${village.outskirts.x.toFixed(2)}`;
  const surface = view.bake.ensure(key, (g) => paintGround(g, frame, radius, village));
  if (surface) {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(surface, frame.x, frame.y, frame.width, frame.height);
  } else {
    polygon(ctx, [iso(-radius, -radius), iso(radius, -radius), iso(radius, radius), iso(-radius, radius)], "#6f9f48", "#4c7a2c", 3);
  }
  drawFlatGround(ctx, village, lod);

  const lit = lanternsLit(light);
  const gate = entrance(village);
  const workshops = new Map(village.workshops.map((w) => [w.project, w] as const));

  type Item = { depth: number; draw: () => void; plate?: () => Plate | undefined };
  const items: Item[] = [];
  for (const post of lanterns(village)) {
    if (visible(iso(post.x, post.y))) items.push({ depth: post.x + post.y, draw: () => drawLantern(ctx, post, lit) });
  }
  items.push({ depth: 0.3, draw: () => drawFountain(ctx) });
  items.push({ depth: MARKET.x + MARKET.y, draw: () => drawMarket(ctx) });
  items.push({ depth: gate.x + gate.y, draw: () => drawSign(ctx, gate, view.labels, Math.min(3, Math.max(0.75, 1 / zoom))) });

  const buildings: BuildingHit[] = [];
  const forgeCrew = forgeMembers(village.workshops);
  const glows: { at: Pt; radius: number }[] = [];
  const asScreen = (p: Pt) => toScreen(camera, p, size);
  for (const workshop of village.workshops) {
    if (workshop.inForge) continue;
    const open = state.open.get(workshop.project) ?? 0;
    const highlight = state.selected === workshop.project ? "selected" : state.hover === workshop.project ? "hover" : "none";
    const occupants = village.apprentices.filter((a) => a.place === "workshop" && a.project === workshop.project).length;
    const f = footprintOf(workshop);
    if (!visible(iso(f.x + f.w / 2, f.y + f.d / 2))) continue;
    items.push({
      depth: buildingDepth(workshop),
      draw: () => {
        drawBuilding(ctx, workshop, { open, lit, lod, highlight, occupants });
        buildings.push({ workshop, outline: outlineOf(workshop, open).map(asScreen) });
        if (lit) for (const at of windowGlows(workshop)) glows.push({ at, radius: 34 });
      },
      plate: () => {
        const [sx, sy] = asScreen(iso(f.x + f.w / 2, f.y + f.d / 2, (f.H + f.rh) * (1 - open * 0.8) + 14));
        const badges = badgesOf(state.plates?.[workshop.project]);
        return {
          rank: RANK.workshop,
          slides: false,
          box: workshopBox(ctx, workshop.name, badges, sx, sy - 4),
          draw: (dy) => drawWorkshopPlate(ctx, workshop.name, colorOf(workshop), badges, sx, sy - 4 + dy),
        };
      },
    });
  }

  const people: PersonHit[] = [];
  const now = state.now ?? Date.now();
  const still = state.still ?? false;
  const stand = (prop: Prop) => items.push({ depth: prop.depth, draw: () => prop.draw(ctx) });
  for (const workshop of village.workshops) {
    const f = footprintOf(workshop);
    if (!workshop.inForge && visible(iso(f.x + f.w / 2, f.y + f.d / 2))) yardProps(workshop).forEach(stand);
  }
  if (forgeCrew.length > 0) {
    const open = Math.max(...forgeCrew.map((m) => state.open.get(m.project) ?? 0));
    const { x, y, w, d } = FORGE_BODY;
    const near = [iso(x, y), iso(x + w, y), iso(x, y + d), iso(x + w, y + d)];
    if (near.some(visible) || (near[0]![0] < view0.x0 && near[1]![0] > view0.x1)) {
      forgeProps().forEach(stand);
      items.push({
        depth: forgeDepth,
        draw: () => {
          drawForge(ctx, forgeCrew, { open, lit, lod, hover: state.hover, selected: state.selected });
          for (const hit of forgeHits(forgeCrew, open)) buildings.push({ workshop: hit.workshop, outline: hit.outline.map(asScreen) });
          if (lit) for (const at of forgeGlows(forgeCrew)) glows.push({ at, radius: 40 });
        },
      });
      items.push({
        depth: plaqueDepth,
        draw: () => {},
        plate: () => {
          const anchor = asScreen(plaqueAt);
          return { rank: RANK.plaque, slides: false, box: plaqueBox(ctx, forgeCrew, view.labels.forge, anchor), draw: (dy) => drawPlaque(ctx, forgeCrew, view.labels.forge, [anchor[0], anchor[1] + dy]) };
        },
      });
    }
  }
  if (scenery?.key !== key) {
    const network = roadsOf(village);
    const roads: [Pt, Pt][] = [...network.footpaths, ...network.trails].map(([a, b]) => [[a.x, a.y], [b.x, b.y]]);
    for (const line of [network.avenue, ...network.lanes]) {
      for (let i = 1; i < line.length; i++) roads.push([[line[i - 1]!.x, line[i - 1]!.y], [line[i]!.x, line[i]!.y]]);
    }
    const sites: Pt[] = [...pocketsFor(village.rings), overflowFor("grove", village.rings), overflowFor("outcrop", village.rings), overflowFor("pond", village.rings)].map((p) => [p.at.x, p.at.y]);
    sites.push([MARKET.x, MARKET.y]);
    scenery = { key, plan: sceneryPlan(radius, keepClear(village), roads, sites, village.workshops.length) };
  }
  scenery.plan.forEach((item, i) => {
    if (visible(iso(item.x, item.y))) stand(sceneryProp(item, i));
  });
  if (visible(iso(village.outskirts.x, village.outskirts.y))) campProps(village.outskirts, still ? 0 : now).forEach(stand);
  const clock = new Date(now);
  const spots = apprenticeSpots(village);
  const names = { square: view.labels.square, forge: view.labels.forge, outskirts: view.labels.outskirts, market: view.labels.market, grove: view.labels.grove, quarry: view.labels.quarry, lake: view.labels.lake, road: view.labels.road };
  const plateSpots: PlateSpot[] = [];
  const folded = new Set<string>();
  const away: Target[] = [];
  const targetOf = (apprentice: Apprentice, workshop: Workshop | undefined): Pt | undefined => {
    const site = apprentice.work?.site;
    if (!site) return undefined;
    const center = centerOf(site, village.rings);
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
    const waiting = standing.state === "waiting";
    if (waiting && pickable && !standing.walk) away.push({ id: apprentice.id, at: asScreen([p[0], p[1] - HEAD / 2]) });
    if (!visible(p)) return;
    const working = !standing.walk && apprentice.work !== undefined && standing.state === "working";
    const where = placeOf({ apprentice, workshop, at: spot, walking: standing.walk !== undefined, site: working ? apprentice.work!.site : undefined }, names);
    plateSpots.push({ id: apprentice.id, place: where.key, label: where.label, waiting, x: p[0], y: p[1], color });
    items.push({
      depth: spot.x + spot.y + 0.01,
      draw: () => {
        drawApprentice(ctx, standing, zoom, now, still);
        if (!pickable) return;
        const [sx, sy] = asScreen(p);
        people.push({ apprentice, left: sx - 11 * zoom, right: sx + 11 * zoom, top: sy - 58 * zoom, bottom: sy + 4 * zoom });
      },
      plate: () => {
        if (folded.has(apprentice.id)) return undefined;
        const [sx, sy] = asScreen([p[0], p[1] - HEAD]);
        return {
          rank: waiting ? RANK.waiting : RANK.tag,
          slides: waiting,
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
    place(
      {
        apprentice,
        spot: walk ? walkAt(walk, now).at : spot,
        color: workshop ? colorOf(workshop) : "#8a8178",
        state: stateOf(apprentice, village, clock),
        walk,
        target: targetOf(apprentice, workshop),
      },
      tagOf(apprentice, village, view.labels.unlabelled),
      contextBarOf(apprentice, village),
      true,
      workshop,
    );
  }
  for (const walk of state.walks?.values() ?? []) {
    if (walk.leaving) {
      place({ apprentice: walk.apprentice, spot: walkAt(walk, now).at, color: walk.color, state: "working", walk }, tagOf(walk.apprentice, village, view.labels.unlabelled), undefined, false, undefined);
    }
  }

  items.sort((a, b) => a.depth - b.depth);
  for (const item of items) item.draw();

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (light.tint !== "#ffffff") {
    ctx.globalCompositeOperation = "multiply";
    ctx.fillStyle = light.tint;
    ctx.fillRect(0, 0, size.width, size.height);
    ctx.globalCompositeOperation = "source-over";
  }
  if (lit) {
    ctx.globalCompositeOperation = "screen";
    const spots: { at: Pt; radius: number }[] = [...glows];
    for (const post of lanterns(village)) spots.push({ at: iso(post.x, post.y, 38), radius: 120 });
    for (const { at, radius: r } of spots) {
      const [sx, sy] = asScreen(at);
      const rr = r * zoom;
      if (sx < -rr || sy < -rr || sx > size.width + rr || sy > size.height + rr) continue;
      const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
      g.addColorStop(0, `rgba(255,190,100,${0.34 * light.night})`);
      g.addColorStop(1, "rgba(255,190,100,0)");
      ctx.fillStyle = g;
      ctx.fillRect(sx - rr, sy - rr, rr * 2, rr * 2);
    }
    ctx.globalCompositeOperation = "source-over";
  }

  // Labels go on last, in screen pixels: one size at any zoom, and no post or roof can cover them.
  const placeLabel = (text: string, at: Pt, below: number) => {
    const [sx, sy] = asScreen(at);
    if (sx > -100 && sx < size.width + 100 && sy > -30 && sy < size.height + 30) label(ctx, text, sx, sy + below, PLACE_LABEL.bg, PLACE_LABEL.fg, 11);
  };
  placeLabel(view.labels.square, iso(0, SQUARE_HALF + 0.2), 4);
  placeLabel(view.labels.market, iso(MARKET.x, MARKET.y), 6);
  placeLabel(view.labels.outskirts, iso(village.outskirts.x, village.outskirts.y + OUTSKIRTS_HALF + 0.3), 0);
  const crowds = clusterPlates(plateSpots, zoom).flatMap((c) => (c.kind === "cluster" ? [c] : []));
  for (const crowd of crowds) for (const id of crowd.ids) folded.add(id);
  const plates: Plate[] = [];
  for (const item of items) {
    const plate = item.plate?.();
    if (plate) plates.push(plate);
  }
  for (const crowd of crowds) {
    const [sx, sy] = asScreen([crowd.x, crowd.y - HEAD]);
    plates.push({
      rank: RANK.cluster,
      slides: true,
      box: clusterBox(ctx, crowd.label, crowd.colors, sx, sy - 6),
      draw: (dy) => drawCluster(ctx, crowd.label, crowd.colors, sx, sy - 6 + dy),
    });
  }
  const shown = arrange(plates);
  for (const { plate, dy } of shown) plate.draw(dy);

  const arrows = edgeArrows(away, size);
  for (const arrow of arrows) drawArrow(ctx, arrow, now, still);

  return { people, buildings, arrows, plates: shown.map(({ plate, dy }) => ({ ...plate.box, top: plate.box.top + dy })) };
}
