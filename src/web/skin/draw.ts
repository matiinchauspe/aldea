import type { Apprentice, Village, Workshop } from "../../model/village";

const TW = 64;
const TH = 32;
const WALL_H = 44;
const ROOF_H = 26;
const HALF_W = 1.7;
const HALF_D = 1.2;
const SQUARE_HALF = 2.5;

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

/** Until the workshop sheet carries a colour, a project's own name picks a stable one. */
export function workshopColor(project: string): string {
  return hsl(hash(project), 38, 36);
}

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
  for (const workshop of village.workshops) reach(workshop.plot.x, workshop.plot.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const scale = Math.max(0.2, Math.min(1.5, (size.width * 0.94) / (maxX - minX), (size.height * 0.92) / (maxY - minY)));
  return { scale, origin: [-(minX + maxX) / 2, -(minY + maxY) / 2] };
}

function drawGround(ctx: CanvasRenderingContext2D, village: Village, size: Size, squareLabel: string) {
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

  label(ctx, squareLabel, fx, iso(0, SQUARE_HALF + 0.2)[1] + 4, "rgba(23,17,13,.72)", "#f3ead9", 11);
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
  const [x0, x1, y0, y1] = [x - HALF_W, x + HALF_W, y - HALF_D, y + HALF_D];
  const roof = workshopColor(workshop.project);

  polygon(ctx, [iso(x0, y1), iso(x1, y1), iso(x1, y1, WALL_H), iso(x0, y1, WALL_H)], "#d6c6a4");
  polygon(ctx, [iso(x1, y1), iso(x1, y0), iso(x1, y0, WALL_H), iso(x1, y1, WALL_H)], "#b3a283");

  const doorX = x - 0.35;
  polygon(ctx, [iso(doorX, y1), iso(doorX + 0.7, y1), iso(doorX + 0.7, y1, 26), iso(doorX, y1, 26)], "#4a3324");

  const apex = iso(x, y, WALL_H + ROOF_H);
  polygon(ctx, [iso(x0 - 0.2, y1 + 0.2, WALL_H), iso(x1 + 0.2, y1 + 0.2, WALL_H), apex], roof);
  polygon(ctx, [iso(x1 + 0.2, y1 + 0.2, WALL_H), iso(x1 + 0.2, y0 - 0.2, WALL_H), apex], `color-mix(in srgb, ${roof} 70%, black)`);

  const [sx, sy] = iso(x, y, WALL_H + ROOF_H);
  label(ctx, workshop.name, sx, sy - 24, "rgba(23,17,13,.78)", "#f3ead9", 12);
}

const SKIN = ["#f1c9a5", "#e0ac80", "#c68a5e", "#8d5a3b"];
const CLOTH = ["#e6d8bd", "#c9b48f", "#b8c4cc", "#a9b48e"];

function drawApprentice(ctx: CanvasRenderingContext2D, apprentice: Apprentice, at: { x: number; y: number }) {
  const [px, py] = iso(at.x, at.y);
  const h = hash(apprentice.id);
  const color = workshopColor(apprentice.project);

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

export function drawVillage(ctx: CanvasRenderingContext2D, village: Village, size: Size, squareLabel: string) {
  const { scale, origin } = fit(village, size);
  ctx.save();
  ctx.translate(size.width / 2, size.height / 2);
  ctx.scale(scale, scale);
  ctx.translate(origin[0], origin[1]);

  drawGround(ctx, village, size, squareLabel);

  type Item = { depth: number; draw: () => void; plate?: () => void };
  const items: Item[] = [];
  for (const workshop of village.workshops) {
    items.push({ depth: workshop.plot.x + workshop.plot.y, draw: () => drawWorkshop(ctx, workshop) });
  }
  const byProject = new Map<string, number>();
  for (const apprentice of village.apprentices) {
    const workshop = village.workshops.find((w) => w.project === apprentice.project);
    if (!workshop) continue;
    const index = byProject.get(apprentice.project) ?? 0;
    byProject.set(apprentice.project, index + 1);
    const spot = standingSpot(workshop, index);
    const [px, py] = iso(spot.x, spot.y);
    items.push({
      depth: spot.x + spot.y,
      draw: () => drawApprentice(ctx, apprentice, spot),
      plate: () => label(ctx, apprentice.nameplate, px, py - 62, "rgba(23,17,13,.85)", "#f3ead9", 11),
    });
  }
  items.sort((a, b) => a.depth - b.depth);
  for (const item of items) item.draw();
  for (const item of items) item.plate?.();

  ctx.restore();
}
