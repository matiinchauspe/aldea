import type { Apprentice, Village, Workshop } from "../../model/village";
import { buildingDepth, colorOf, drawBuilding, outlineOf, windowGlows } from "./buildings";
import { toScreen, type Camera, type Size } from "./camera";
import { hash, noise } from "./colors";
import { lanternsLit, type Light } from "./daylight";
import { groundFrame, type GroundBake } from "./ground";
import { iso, type Pt } from "./iso";
import {
  entrance,
  FORGE_YARD,
  footprintOf,
  islandBounds,
  islandRadius,
  lanterns,
  outskirtsSpot,
  OUTSKIRTS_HALF,
  SQUARE_HALF,
  standingSpot,
} from "./layout";
import type { BuildingHit, PersonHit } from "./pick";
import { paintGround, roadTo } from "./terrain";

type Ctx = CanvasRenderingContext2D;

export interface Labels {
  square: string;
  forge: string;
  outskirts: string;
  subtitle: string;
  counts: string;
}

export interface SceneState {
  open: ReadonlyMap<string, number>;
  hover?: string;
  selected?: string;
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
}

const LOD_ZOOM = 0.3;

const SKIN = ["#f1c9a5", "#e0ac80", "#c68a5e", "#8d5a3b"];
const CLOTH = ["#e6d8bd", "#c9b48f", "#b8c4cc", "#a9b48e"];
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

function road(ctx: Ctx, from: Pt, to: Pt, width: number, fill: string) {
  const a = iso(from[0], from[1]);
  const b = iso(to[0], to[1]);
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(95,90,45,.16)";
  ctx.lineWidth = width + 8;
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = width;
  ctx.stroke();
}

function drawFlatGround(ctx: Ctx, village: Village, labels: Labels, lod: boolean) {
  const gate = entrance(village);
  road(ctx, [0, 0], [gate.x, gate.y], 24, "#8d8573");
  village.workshops.forEach((_, i) => {
    const [from, to] = roadTo(village, i);
    road(ctx, from, to, 14, "#bfa06a");
  });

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
  label(ctx, labels.square, 0, iso(0, SQUARE_HALF + 0.2)[1] + 4, "rgba(23,17,13,.72)", "#f3ead9", 11);

  if (village.workshops.some((w) => w.inForge)) {
    const { x0, x1, y0, y1 } = FORGE_YARD;
    polygon(ctx, [iso(x0, y0), iso(x1, y0), iso(x1, y1), iso(x0, y1)], "#7d6f5c");
    label(ctx, labels.forge, iso((x0 + x1) / 2, y1)[0], iso((x0 + x1) / 2, y1 + 0.3)[1], "rgba(23,17,13,.78)", "#f5c45e", 12);
  }

  const { x, y } = village.outskirts;
  const half = OUTSKIRTS_HALF;
  polygon(ctx, [iso(x - half, y - half), iso(x + half, y - half), iso(x + half, y + half), iso(x - half, y + half)], "#8a8a56");
  label(ctx, labels.outskirts, iso(x, y)[0], iso(x, y + half + 0.3)[1], "rgba(23,17,13,.72)", "#f3ead9", 11);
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
  g.addColorStop(0, "#8a5c34");
  g.addColorStop(1, "#6b4426");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.roundRect(-w / 2, y, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = "#3b2414";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f6e6c4";
  ctx.font = "800 20px Georgia, system-ui, serif";
  ctx.fillText("Aldea", 0, y + 18);
  ctx.fillStyle = "#e9d6ae";
  ctx.font = "600 11px system-ui, sans-serif";
  ctx.fillText(labels.subtitle, 0, y + 36);
  ctx.font = "650 10.5px system-ui, sans-serif";
  const cw = ctx.measureText(labels.counts).width + 20;
  const cy = y + h + 8;
  ctx.fillStyle = "#7a5232";
  ctx.beginPath();
  ctx.roundRect(-cw / 2, cy, cw, 18, 4);
  ctx.fill();
  ctx.strokeStyle = "#3b2414";
  ctx.stroke();
  ctx.fillStyle = "#f3e3c2";
  ctx.fillText(labels.counts, 0, cy + 9.5);
  ctx.restore();
}

function drawApprentice(ctx: Ctx, apprentice: Apprentice, at: { x: number; y: number }, color: string) {
  const [px, py] = iso(at.x, at.y);
  const h = hash(apprentice.id);
  ctx.beginPath();
  ctx.ellipse(px, py, 9, 4.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(0,0,0,.25)";
  ctx.fill();
  ctx.fillStyle = "#4a3f35";
  ctx.fillRect(px - 5, py - 9, 4, 9);
  ctx.fillRect(px + 1, py - 9, 4, 9);
  ctx.beginPath();
  ctx.roundRect(px - 8, py - 25, 16, 17, 4);
  ctx.fillStyle = CLOTH[h % CLOTH.length]!;
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(px - 8, py - 25, 16, 4);
  ctx.fillRect(px - 8, py - 15, 16, 3);
  ctx.beginPath();
  ctx.arc(px, py - 31, 7, 0, Math.PI * 2);
  ctx.fillStyle = SKIN[(h >>> 4) % SKIN.length]!;
  ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(px - 7, py - 35, 14, 3);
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
  const key = `${radius}|${village.workshops.map((w) => `${w.plot.x.toFixed(2)},${w.plot.y.toFixed(2)},${w.tier}`).join(";")}|${village.outskirts.x.toFixed(2)}`;
  const surface = view.bake.ensure(key, (g) => paintGround(g, frame, radius, village));
  if (surface) {
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(surface, frame.x, frame.y, frame.width, frame.height);
  } else {
    polygon(ctx, [iso(-radius, -radius), iso(radius, -radius), iso(radius, radius), iso(-radius, radius)], "#6f9f48", "#4c7a2c", 3);
  }
  drawFlatGround(ctx, village, view.labels, lod);

  const lit = lanternsLit(light);
  const gate = entrance(village);
  const workshops = new Map(village.workshops.map((w) => [w.project, w] as const));
  const labelScale = Math.min(2, Math.max(0.85, 0.9 / zoom));

  type Item = { depth: number; draw: () => void; plate?: () => void };
  const items: Item[] = [];
  for (const post of lanterns(village)) {
    if (visible(iso(post.x, post.y))) items.push({ depth: post.x + post.y, draw: () => drawLantern(ctx, post, lit) });
  }
  items.push({ depth: 0.3, draw: () => drawFountain(ctx) });
  items.push({ depth: gate.x + gate.y, draw: () => drawSign(ctx, gate, view.labels, Math.min(3, Math.max(0.75, 1 / zoom))) });

  const buildings: BuildingHit[] = [];
  const glows: { at: Pt; radius: number }[] = [];
  const asScreen = (p: Pt) => toScreen(camera, p, size);
  for (const workshop of village.workshops) {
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
        const top = iso(f.x + f.w / 2, f.y + f.d / 2, (f.H + f.rh) * (1 - open * 0.8) + 40);
        ctx.save();
        ctx.translate(top[0], top[1]);
        ctx.scale(labelScale, labelScale);
        label(ctx, workshop.name, 0, -12, "rgba(23,17,13,.78)", "#f3ead9", 12);
        ctx.restore();
      },
    });
  }

  const people: PersonHit[] = [];
  const byPlace = new Map<string, number>();
  for (const apprentice of village.apprentices) {
    const workshop: Workshop | undefined = apprentice.place === "workshop" ? workshops.get(apprentice.project) : undefined;
    if (apprentice.place === "workshop" && !workshop) continue;
    const place = workshop ? workshop.project : "\0outskirts";
    const index = byPlace.get(place) ?? 0;
    byPlace.set(place, index + 1);
    const spot = workshop ? standingSpot(workshop, index) : outskirtsSpot(village.outskirts, index);
    const p = iso(spot.x, spot.y);
    if (!visible(p)) continue;
    const color = workshop ? colorOf(workshop) : "#8a8178";
    items.push({
      depth: spot.x + spot.y + 0.01,
      draw: () => {
        drawApprentice(ctx, apprentice, spot, color);
        const [sx, sy] = asScreen(p);
        people.push({ apprentice, left: sx - 11 * zoom, right: sx + 11 * zoom, top: sy - 40 * zoom, bottom: sy + 4 * zoom });
      },
      plate: () => {
        ctx.save();
        ctx.translate(p[0], p[1] - 62);
        ctx.scale(labelScale, labelScale);
        label(ctx, apprentice.nameplate, 0, -9, "rgba(23,17,13,.85)", "#f3ead9", 11);
        ctx.restore();
      },
    });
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

  ctx.setTransform(world.dpr, 0, 0, world.dpr, world.e, world.f);
  for (const item of items) item.plate?.();

  return { people, buildings };
}
