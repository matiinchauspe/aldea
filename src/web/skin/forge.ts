import type { Workshop } from "../../model/village";
import { backWalls, buildingHit, chimney, colorOf, drawShell, ellipse, faceX, faceY, floor, fp, roof, solid, windowOn, type Face } from "./buildings";
import { rgba } from "./colors";
import type { Box } from "./declutter";
import { iso, type Pt } from "./iso";
import type { BuildingHit } from "./pick";
import { forgeBay, FORGE_BODY, STYLES, type Style } from "./layout";

type Ctx = CanvasRenderingContext2D;

const STYLE: Style = { ...STYLES.forge, w: FORGE_BODY.w, d: FORGE_BODY.d, H: FORGE_BODY.H, rh: FORGE_BODY.rh };
const ROOF = "#5e3d2b";
const DOOR_HALF = 1.9;
const PLAQUE_AT = { x: -4.6, y: 5.8 };

/** On the back slope, so the smoke rises behind the ridge rather than out of the door. */
export const FORGE_CHIMNEYS = [0.25, 0.75].map((t) => ({ x: FORGE_BODY.x + 1.3, y: FORGE_BODY.y + FORGE_BODY.d * t }));

export interface ForgeLook {
  /** A bay's hover or selection opens the whole roof, so this is the most open of its members. */
  open: number;
  lit: boolean;
  lod: boolean;
  hover?: string;
  selected?: string;
}

export const forgeDepth = FORGE_BODY.x + FORGE_BODY.y + Math.min(FORGE_BODY.w, FORGE_BODY.d);
export const plaqueDepth = PLAQUE_AT.x + PLAQUE_AT.y;
export const plaqueAt = iso(PLAQUE_AT.x, PLAQUE_AT.y);

const bayMiddle = (i: number, count: number) => {
  const { y0, y1 } = forgeBay(i, count);
  return (y0 + y1) / 2;
};

export function forgeHits(members: readonly Workshop[], open: number): BuildingHit[] {
  return members.map((workshop, i) => {
    const { y0, y1 } = forgeBay(i, members.length);
    return buildingHit(workshop, { ...FORGE_BODY, y: y0, d: y1 - y0 }, open);
  });
}

export function forgeGlows(members: readonly Workshop[]): Pt[] {
  const { x, y, w, d, H } = FORGE_BODY;
  const glows: Pt[] = [iso(x + w, y + d / 2, 16)];
  members.forEach((_, i) => {
    const v = bayMiddle(i, members.length);
    if (Math.abs(v - (y + d / 2)) > DOOR_HALF + 0.9) glows.push(iso(x + w, v, H * 0.6));
  });
  return glows;
}

function pennant(ctx: Ctx, at: Pt, color: string) {
  ctx.strokeStyle = "#2b2b2b";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(at[0], at[1]);
  ctx.lineTo(at[0], at[1] - 20);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(at[0], at[1] - 20);
  ctx.lineTo(at[0] + 13, at[1] - 16);
  ctx.lineTo(at[0], at[1] - 12);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,.3)";
  ctx.lineWidth = 1;
  ctx.stroke();
}

function bayDoor(ctx: Ctx, front: Face, u: number) {
  const h = 34;
  const frame = [front(u - DOOR_HALF, 0), front(u + DOOR_HALF, 0), front(u + DOOR_HALF, h), front(u - DOOR_HALF, h)];
  fp(ctx, frame, "#1c120c");
  const c = front(u, 12);
  const glow = ctx.createRadialGradient(c[0], c[1], 4, c[0], c[1], 70);
  glow.addColorStop(0, "rgba(255,140,40,.6)");
  glow.addColorStop(1, "rgba(60,20,8,.2)");
  fp(ctx, frame, glow);
  for (const post of [u - DOOR_HALF, u, u + DOOR_HALF]) fp(ctx, [front(post - 0.08, 0), front(post + 0.08, 0), front(post + 0.08, h), front(post - 0.08, h)], "#5a3b24");
  fp(ctx, [front(u - DOOR_HALF - 0.1, h), front(u + DOOR_HALF + 0.1, h), front(u + DOOR_HALF + 0.1, h + 5), front(u - DOOR_HALF - 0.1, h + 5)], "#4a3020");
}

function decorate(ctx: Ctx, members: readonly Workshop[], look: ForgeLook) {
  const { x, y, w, d } = FORGE_BODY;
  const front = faceX(x + w, y);
  const mid = d / 2;
  bayDoor(ctx, front, mid);
  members.forEach((member, i) => {
    const u = bayMiddle(i, members.length) - y;
    ctx.beginPath();
    ctx.fillStyle = colorOf(member);
    const tag = front(u, 47);
    ctx.roundRect(tag[0] - 9, tag[1] - 3, 18, 7, 2);
    ctx.fill();
    ctx.strokeStyle = "#2b1a10";
    ctx.lineWidth = 1;
    ctx.stroke();
    if (Math.abs(u - mid) > DOOR_HALF + 0.9) windowOn(ctx, front, u - 0.28, 0.56, 22, 38, look.lit);
  });
  const gable = faceY(x, y + d);
  for (const u of [1.2, 3.2]) windowOn(ctx, gable, u, 0.6, 24, 40, look.lit);
}

function station(ctx: Ctx, cx: number, cy: number, color: string) {
  fp(ctx, [iso(cx - 0.5, cy - 0.9), iso(cx + 0.5, cy - 0.9), iso(cx + 0.5, cy + 0.9), iso(cx - 0.5, cy + 0.9)], rgba(color, 0.45), "rgba(240,200,120,.4)", 1.5);
  solid(ctx, cx - 0.15, cy - 0.2, 0, 0.3, 0.4, 8, "#3a3a40");
  solid(ctx, cx - 0.2, cy - 0.3, 8, 0.4, 0.6, 4, "#55555c");
  const ember = iso(cx, cy + 0.55, 3);
  ellipse(ctx, ember[0], ember[1], 4, 2, "#ff8a1f");
}

function interior(ctx: Ctx, members: readonly Workshop[], lod: boolean) {
  floor(ctx, FORGE_BODY, STYLE);
  backWalls(ctx, FORGE_BODY, STYLE, lod);
  members.forEach((member, i) => station(ctx, FORGE_BODY.x + 1.45, bayMiddle(i, members.length), colorOf(member)));
}

function crown(ctx: Ctx, members: readonly Workshop[], lod: boolean) {
  const { x, w, H, rh } = FORGE_BODY;
  roof(ctx, FORGE_BODY, STYLE, ROOF, lod);
  for (const c of FORGE_CHIMNEYS) chimney(ctx, FORGE_BODY, c.x, c.y);
  members.forEach((member, i) => pennant(ctx, iso(x + w / 2, bayMiddle(i, members.length), H + rh), colorOf(member)));
}

export function drawForge(ctx: Ctx, members: readonly Workshop[], look: ForgeLook) {
  const { x, w } = FORGE_BODY;
  const marked = members.findIndex((m) => m.project === look.selected);
  const hovered = members.findIndex((m) => m.project === look.hover);
  drawShell(ctx, FORGE_BODY, STYLE, { open: look.open, lit: look.lit, lod: look.lod, highlight: "none", occupants: 0 }, {
    interior: () => interior(ctx, members, look.lod),
    decorate: () => decorate(ctx, members, look),
    crown: () => crown(ctx, members, look.lod),
  });
  for (const [index, stroke, width] of [[hovered, "rgba(255,245,220,.85)", 2], [marked, "#f5c45e", 3]] as const) {
    if (index < 0) continue;
    const { y0, y1 } = forgeBay(index, members.length);
    const wallH = FORGE_BODY.H * (1 - look.open) + 9 * look.open;
    fp(ctx, [iso(x + w, y0, 0), iso(x + w, y1, 0), iso(x + w, y1, wallH), iso(x + w, y0, wallH)], null, stroke, width);
  }
}

const SIGN_FONT = "system-ui, -apple-system, sans-serif";

export const PLAQUE_INK = { title: "#f7ecd6", names: "#c2ae8e", boardTop: "#4c3524", boardBottom: "#32231a" };

function plaqueSize(ctx: Ctx, members: readonly Workshop[], title: string) {
  ctx.font = `11px ${SIGN_FONT}`;
  const names = members.map((m) => ({ name: m.name, color: colorOf(m), width: ctx.measureText(m.name).width + 18 }));
  const row = names.reduce((sum, n) => sum + n.width, 0) - 8;
  ctx.font = `700 13px ${SIGN_FONT}`;
  return { names, w: Math.max(row, ctx.measureText(title).width) + 22, h: 44 };
}

/** The board and its hangers, in the same screen pixels `drawPlaque` paints them. */
export function plaqueBox(ctx: Ctx, members: readonly Workshop[], title: string, anchor: Pt): Box {
  const { w, h } = plaqueSize(ctx, members, title);
  return { left: anchor[0] - w / 2, top: anchor[1] - 2, width: w + 2, height: h + 8 + 3 };
}

/** Clicks pass through it, like any tool plaque. */
export function drawPlaque(ctx: Ctx, members: readonly Workshop[], title: string, anchor: Pt) {
  ctx.save();
  ctx.translate(anchor[0], anchor[1]);
  const { names, w, h } = plaqueSize(ctx, members, title);
  const bx = -w / 2;
  const by = 6;
  ctx.strokeStyle = "#3a2617";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-w / 2 + 14, by);
  ctx.lineTo(-w / 2 + 18, -2);
  ctx.moveTo(w / 2 - 14, by);
  ctx.lineTo(w / 2 - 18, -2);
  ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath();
  ctx.roundRect(bx + 2, by + 3, w, h, 7);
  ctx.fill();
  const grad = ctx.createLinearGradient(0, by, 0, by + h);
  grad.addColorStop(0, PLAQUE_INK.boardTop);
  grad.addColorStop(1, PLAQUE_INK.boardBottom);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, 7);
  ctx.fill();
  ctx.strokeStyle = "#1b120c";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = PLAQUE_INK.title;
  ctx.fillText(title, bx + 11, by + 15);
  ctx.font = `11px ${SIGN_FONT}`;
  let at = bx + 11;
  for (const n of names) {
    ctx.beginPath();
    ctx.arc(at + 3, by + 33, 3, 0, Math.PI * 2);
    ctx.fillStyle = n.color;
    ctx.fill();
    ctx.fillStyle = PLAQUE_INK.names;
    ctx.fillText(n.name, at + 10, by + 33);
    at += n.width;
  }
  ctx.restore();
}
