import type { Apprentice, Tier, Village, Workshop } from "../../model/village";

const TW = 64;
const TH = 32;
const WALL_H = 44;
const ROOF_H = 26;
const HALF_W = 1.7;
const HALF_D = 1.2;
const SQUARE_HALF = 2.5;
/** Each plot is sized for a Hall, so a building growing a tier never reaches a neighbour. */
const TIER_SCALE: Record<Tier, number> = { cabin: 0.78, house: 1, hall: 1.2 };
/** The Forge's yard, matching the model's Forge slots. */
const FORGE_YARD = { x0: -10.5, x1: 10.5, y0: -14.5, y1: -5.2 };
const OUTSKIRTS_HALF = 4;

export interface Labels {
  square: string;
  forge: string;
  outskirts: string;
}

export interface Size {
  width: number;
  height: number;
}

type Pt = [number, number];

const iso = (x: number, y: number, z = 0): Pt => [((x - y) * TW) / 2, ((x + y) * TH) / 2 - z];

export function hash(text: string): number {
  let h = 2166136261;
  for (const ch of text) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hsl(h: number, s: number, l: number): string {
  return `hsl(${h % 360} ${s}% ${l}%)`;
}

export function workshopColor(project: string): string {
  return hsl(hash(project), 38, 36);
}

const colorOf = (workshop: Workshop | undefined, project: string) => workshop?.color ?? workshopColor(project);

function polygon(ctx: CanvasRenderingContext2D, points: Pt[], fill: string, stroke = "rgba(0,0,0,.28)") {
  ctx.beginPath();
  points.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
}

/** Staggered so each nameplate sits on its own line instead of over its neighbour's. */
export function standingSpot(workshop: Workshop, index: number): { x: number; y: number } {
  const side = (index % 2) * 0.5;
  return {
    x: workshop.plot.x + 0.3 + index * 0.6 + side,
    y: workshop.plot.y + HALF_D + 0.9 + index * 0.6 - side,
  };
}

function outskirtsSpot(at: { x: number; y: number }, index: number): { x: number; y: number } {
  const side = (index % 2) * 0.5;
  return { x: at.x - 1.5 + index * 0.6 + side, y: at.y - 1.5 + index * 0.6 - side };
}

function fit(village: Village, size: Size): { scale: number; origin: Pt } {
  const xs: number[] = [];
  const ys: number[] = [];
  const reach = (x: number, y: number) => {
    for (const [px, py] of [iso(x - 3, y - 3), iso(x + 3, y + 3), iso(x - 3, y + 4), iso(x + 3, y - 3, WALL_H + ROOF_H)]) {
      xs.push(px);
      ys.push(py);
    }
  };
  reach(0, 0);
  reach(village.outskirts.x, village.outskirts.y);
  for (const workshop of village.workshops) reach(workshop.plot.x, workshop.plot.y);
  if (village.workshops.some((w) => w.inForge)) {
    reach(FORGE_YARD.x0, FORGE_YARD.y0);
    reach(FORGE_YARD.x1, FORGE_YARD.y1);
  }
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const scale = Math.max(0.2, Math.min(1.5, (size.width * 0.94) / (maxX - minX), (size.height * 0.92) / (maxY - minY)));
  return { scale, origin: [-(minX + maxX) / 2, -(minY + maxY) / 2] };
}

function drawGround(ctx: CanvasRenderingContext2D, village: Village, size: Size, labels: Labels) {
  ctx.fillStyle = "#6f9f48";
  ctx.fillRect(-size.width * 4, -size.height * 4, size.width * 8, size.height * 8);

  ctx.lineCap = "round";
  ctx.strokeStyle = "#bfa06a";
  ctx.lineWidth = 14;
  for (const workshop of village.workshops) {
    const from = iso(0, 0);
    const to = iso(workshop.plot.x, workshop.plot.y + HALF_D + 0.4);
    ctx.beginPath();
    ctx.moveTo(from[0], from[1]);
    ctx.lineTo(to[0], to[1]);
    ctx.stroke();
  }

  polygon(
    ctx,
    [iso(-SQUARE_HALF, -SQUARE_HALF), iso(SQUARE_HALF, -SQUARE_HALF), iso(SQUARE_HALF, SQUARE_HALF), iso(-SQUARE_HALF, SQUARE_HALF)],
    "#a39a88",
  );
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

  label(ctx, labels.square, fx, iso(0, SQUARE_HALF + 0.2)[1] + 4, "rgba(23,17,13,.72)", "#f3ead9", 11);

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

function label(ctx: CanvasRenderingContext2D, text: string, cx: number, top: number, bg: string, fg: string, fontPx: number) {
  ctx.font = `600 ${fontPx}px system-ui, sans-serif`;
  const padX = 6;
  const width = ctx.measureText(text).width + padX * 2;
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

function drawWorkshop(ctx: CanvasRenderingContext2D, workshop: Workshop) {
  const { x, y } = workshop.plot;
  const k = TIER_SCALE[workshop.tier];
  const [halfW, halfD, wallH, roofH] = [HALF_W * k, HALF_D * k, WALL_H * k, ROOF_H * k];
  const [x0, x1, y0, y1] = [x - halfW, x + halfW, y - halfD, y + halfD];
  const roof = colorOf(workshop, workshop.project);

  polygon(ctx, [iso(x0, y1), iso(x1, y1), iso(x1, y1, wallH), iso(x0, y1, wallH)], "#d6c6a4");
  polygon(ctx, [iso(x1, y1), iso(x1, y0), iso(x1, y0, wallH), iso(x1, y1, wallH)], "#b3a283");

  const doorX = x - 0.35;
  polygon(ctx, [iso(doorX, y1), iso(doorX + 0.7, y1), iso(doorX + 0.7, y1, 26), iso(doorX, y1, 26)], "#4a3324");

  const apex = iso(x, y, wallH + roofH);
  polygon(ctx, [iso(x0 - 0.2, y1 + 0.2, wallH), iso(x1 + 0.2, y1 + 0.2, wallH), apex], roof);
  polygon(ctx, [iso(x1 + 0.2, y1 + 0.2, wallH), iso(x1 + 0.2, y0 - 0.2, wallH), apex], `color-mix(in srgb, ${roof} 70%, black)`);

  const [sx, sy] = iso(x, y, wallH + roofH);
  label(ctx, workshop.name, sx, sy - 24, "rgba(23,17,13,.78)", "#f3ead9", 12);
}

const SKIN = ["#f1c9a5", "#e0ac80", "#c68a5e", "#8d5a3b"];
const CLOTH = ["#e6d8bd", "#c9b48f", "#b8c4cc", "#a9b48e"];

function drawApprentice(ctx: CanvasRenderingContext2D, apprentice: Apprentice, at: { x: number; y: number }, color: string) {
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

/** An apprentice's clickable box in canvas pixels, listed back to front like the figures are drawn. */
export interface Hit {
  apprentice: Apprentice;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function drawVillage(ctx: CanvasRenderingContext2D, village: Village, size: Size, labels: Labels): Hit[] {
  const { scale, origin } = fit(village, size);
  ctx.save();
  ctx.translate(size.width / 2, size.height / 2);
  ctx.scale(scale, scale);
  ctx.translate(origin[0], origin[1]);

  drawGround(ctx, village, size, labels);

  type Item = { depth: number; draw: () => void; plate?: () => void };
  const items: Item[] = [];
  for (const workshop of village.workshops) {
    items.push({ depth: workshop.plot.x + workshop.plot.y, draw: () => drawWorkshop(ctx, workshop) });
  }
  const hits: Hit[] = [];
  const byPlace = new Map<string, number>();
  for (const apprentice of village.apprentices) {
    const workshop =
      apprentice.place === "workshop" ? village.workshops.find((w) => w.project === apprentice.project) : undefined;
    if (apprentice.place === "workshop" && !workshop) continue;
    const place = workshop ? workshop.project : "\0outskirts";
    const index = byPlace.get(place) ?? 0;
    byPlace.set(place, index + 1);
    const spot = workshop ? standingSpot(workshop, index) : outskirtsSpot(village.outskirts, index);
    const [px, py] = iso(spot.x, spot.y);
    items.push({
      depth: spot.x + spot.y,
      draw: () => {
        drawApprentice(ctx, apprentice, spot, colorOf(workshop, apprentice.project));
        const x = size.width / 2 + scale * (px + origin[0]);
        const y = size.height / 2 + scale * (py + origin[1]);
        hits.push({ apprentice, left: x - 10 * scale, right: x + 10 * scale, top: y - 40 * scale, bottom: y + 4 * scale });
      },
      plate: () => label(ctx, apprentice.nameplate, px, py - 62, "rgba(23,17,13,.85)", "#f3ead9", 11),
    });
  }
  items.sort((a, b) => a.depth - b.depth);
  for (const item of items) item.draw();
  for (const item of items) item.plate?.();

  ctx.restore();
  return hits;
}
