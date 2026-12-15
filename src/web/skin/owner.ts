import type { Apprentice, Village } from "../../model/village";
import { colorOf } from "./buildings";
import { rgba } from "./colors";
import { iso, type Pt } from "./iso";
import { footprintOf, FORGE_BODY, FORGE_DOOR, forgeBay, forgeMembers, OUTSKIRTS_HALF } from "./layout";

type Ctx = CanvasRenderingContext2D;

export interface Owner {
  /** Where the apprentice's workshop opens onto the ground, in tiles. */
  door: { x: number; y: number };
  /** The ground the owner highlight covers, in tiles. */
  yard: { x: number; y: number; w: number; d: number };
  color: string;
}

const CAMP_GREY = "#8a8178";
const DOOR_GAP = 0.4;
const YARD_MARGIN = 0.3;

/** The Square holds apprentices that have no workshop yet, so it owns none. */
export function ownerOf(village: Village, apprentice: Apprentice): Owner | undefined {
  const workshop = village.workshops.find((w) => w.project === apprentice.project);
  if (workshop?.inForge) {
    const members = forgeMembers(village.workshops);
    const bay = forgeBay(members.indexOf(workshop), members.length);
    const { x, y, w, d } = FORGE_BODY;
    return { door: { x: FORGE_DOOR.x + DOOR_GAP, y: (bay.y0 + bay.y1) / 2 }, yard: { x, y, w, d }, color: colorOf(workshop) };
  }
  if (workshop) {
    const f = footprintOf(workshop);
    return { door: { x: workshop.plot.x, y: workshop.plot.y + f.d / 2 + DOOR_GAP }, yard: f, color: colorOf(workshop) };
  }
  if (apprentice.place !== "outskirts") return undefined;
  const { x, y } = village.outskirts;
  return { door: { x, y }, yard: { x: x - OUTSKIRTS_HALF, y: y - OUTSKIRTS_HALF, w: OUTSKIRTS_HALF * 2, d: OUTSKIRTS_HALF * 2 }, color: CAMP_GREY };
}

/** In the world pass, so the building drawn after it covers the part that would sit behind its walls. */
export function drawOwnerYard(ctx: Ctx, owner: Owner) {
  const { x, y, w, d } = owner.yard;
  const m = YARD_MARGIN;
  const corners: Pt[] = [iso(x - m, y - m), iso(x + w + m, y - m), iso(x + w + m, y + d + m), iso(x - m, y + d + m)];
  ctx.beginPath();
  corners.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
  ctx.closePath();
  ctx.fillStyle = rgba(owner.color, 0.25);
  ctx.fill();
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = "rgba(255,248,230,.95)";
  ctx.lineWidth = 2.2;
  ctx.stroke();
  ctx.setLineDash([]);
}

/** In screen pixels, after the night tint, so the line keeps its colour at any hour. */
export function drawOwnerLine(ctx: Ctx, from: Pt, to: Pt, color: string, seconds: number) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.setLineDash([2, 6]);
  ctx.lineDashOffset = -seconds * 16;
  ctx.beginPath();
  ctx.moveTo(from[0], from[1]);
  ctx.lineTo(to[0], to[1]);
  ctx.strokeStyle = "rgba(20,12,6,.45)";
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.strokeStyle = rgba(color, 0.95);
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(to[0], to[1], 7, 3.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = rgba(color, 0.8);
  ctx.fill();
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 1.2;
  ctx.stroke();
}
