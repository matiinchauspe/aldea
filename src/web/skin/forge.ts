import type { Workshop } from "../../model/village";
import { backWalls, buildingHit, chimney, colorOf, drawShell, ellipse, faceX, faceY, floor, fp, roof, seg, silhouetteOf, solid, windowOn, type Face } from "./buildings";
import { rgba } from "./colors";
import type { Box } from "./declutter";
import { iso, type Pt } from "./iso";
import type { BuildingHit } from "./pick";
import { forgeBay, FORGE_BODY, STYLES, type Style } from "./layout";
import { BADGE_COLORS, PLAQUE_INK } from "./plates";
import type { Badge } from "../../model/plates";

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
  working: ReadonlySet<string>;
  seconds: number;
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

export const forgeSilhouette = (open: number) => silhouetteOf(FORGE_BODY, STYLE, open);

export function forgeHits(members: readonly Workshop[], open: number): BuildingHit[] {
  return members.map((workshop, i) => {
    const { y0, y1 } = forgeBay(i, members.length);
    return { ...buildingHit(workshop, { ...FORGE_BODY, y: y0, d: y1 - y0 }, open), forge: true };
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

export type Instrument = "anvil" | "vise" | "crucible" | "engraver";

const INSTRUMENTS: Record<string, Instrument> = { yunque: "anvil", tenaza: "vise", crisol: "crucible", buril: "engraver" };

export const instrumentOf = (member: Workshop): Instrument => INSTRUMENTS[member.name.toLowerCase()] ?? INSTRUMENTS[member.project.toLowerCase()] ?? "anvil";

const flicker = (t: number, rate: number, a: string, b: string) => (Math.sin(t * rate) > 0 ? a : b);

function anvil(ctx: Ctx, ax: number, ay: number, hot: boolean, t: number) {
  solid(ctx, ax - 0.28, ay - 0.28, 0, 0.56, 0.56, 9, "#6b4a2b");
  solid(ctx, ax - 0.12, ay - 0.1, 9, 0.24, 0.2, 4, "#2e2e33");
  solid(ctx, ax - 0.42, ay - 0.17, 13, 0.84, 0.34, 5, "#45454c");
  fp(ctx, [iso(ax + 0.42, ay - 0.1, 18), iso(ax + 0.42, ay + 0.1, 18), iso(ax + 0.62, ay, 16)], "#3a3a40");
  if (hot) fp(ctx, [iso(ax - 0.15, ay - 0.06, 18.2), iso(ax + 0.2, ay - 0.06, 18.2), iso(ax + 0.2, ay + 0.06, 18.2), iso(ax - 0.15, ay + 0.06, 18.2)], flicker(t, 10, "#ffb02e", "#ff7a1a"));
}

function crucible(ctx: Ctx, ax: number, ay: number, hot: boolean, t: number) {
  solid(ctx, ax - 0.42, ay - 0.42, 0, 0.84, 0.84, 9, "#45454c");
  const [cx, cy] = iso(ax, ay, 9);
  ellipse(ctx, cx, cy, 18, 9, hot ? "#ff7a1a" : "#5a2a1a");
  const pot = (fill: string, x0: number) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(cx + x0 * 11, cy - 2);
    ctx.lineTo(cx + x0 * 8, cy - 17);
    ctx.lineTo(cx + 8, cy - 17);
    ctx.lineTo(cx + 11, cy - 2);
    ctx.closePath();
    ctx.fill();
  };
  pot("#6a5c50", -1);
  pot("rgba(0,0,0,.2)", 0);
  ellipse(ctx, cx, cy - 17, 8, 3.8, hot ? flicker(t, 6, "#ffc23a", "#ff9a2a") : "#7a3a1a");
}

function vise(ctx: Ctx, ax: number, ay: number) {
  solid(ctx, ax - 0.5, ay - 0.36, 0, 1.0, 0.72, 13, "#7a5232");
  solid(ctx, ax + 0.15, ay - 0.15, 13, 0.3, 0.18, 6, "#5c6066");
  solid(ctx, ax + 0.18, ay - 0.14, 19, 0.24, 0.16, 3, "#4a4e54");
  const p = iso(ax - 0.2, ay + 0.1, 13);
  ctx.strokeStyle = "#2e2e33";
  ctx.lineWidth = 2;
  ctx.beginPath();
  seg(ctx, p, [p[0] + 14, p[1] - 5]);
  seg(ctx, [p[0] + 2, p[1] + 1], [p[0] + 15, p[1] - 2]);
  ctx.stroke();
}

function engraver(ctx: Ctx, ax: number, ay: number) {
  solid(ctx, ax - 0.42, ay - 0.3, 0, 0.84, 0.6, 12, "#6e4a2e");
  fp(ctx, [iso(ax - 0.25, ay - 0.2, 12.1), iso(ax + 0.15, ay - 0.2, 12.1), iso(ax + 0.15, ay + 0.2, 12.1), iso(ax - 0.25, ay + 0.2, 12.1)], "#c9ccd2", "rgba(0,0,0,.3)");
  ctx.strokeStyle = "rgba(60,60,70,.6)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let i = 0; i < 3; i++) seg(ctx, iso(ax - 0.2, ay - 0.12 + i * 0.1, 12.2), iso(ax + 0.1, ay - 0.12 + i * 0.1, 12.2));
  ctx.stroke();
  solid(ctx, ax + 0.25, ay + 0.1, 12, 0.08, 0.08, 9, "#f1e6c8");
  const flame = iso(ax + 0.29, ay + 0.14, 23);
  ellipse(ctx, flame[0], flame[1], 1.8, 3, "#ffcf5a");
}

/** Prototype sizes read as dark specks on the wider bays. */
const INSTRUMENT_SCALE = 1.75;

function instrument(ctx: Ctx, kind: Instrument, ax: number, ay: number, hot: boolean, t: number) {
  const [fx, fy] = iso(ax, ay);
  ctx.save();
  ctx.translate(fx, fy);
  ctx.scale(INSTRUMENT_SCALE, INSTRUMENT_SCALE);
  ctx.translate(-fx, -fy);
  if (kind === "vise") vise(ctx, ax, ay);
  else if (kind === "crucible") crucible(ctx, ax, ay, hot, t);
  else if (kind === "engraver") engraver(ctx, ax, ay);
  else anvil(ctx, ax, ay, hot, t);
  ctx.restore();
}

/** Burns whether or not anyone is working. */
export const HEARTH = { x: FORGE_BODY.x + 3.2, y: FORGE_BODY.y + FORGE_BODY.d / 2 };
const TROUGH = { x: HEARTH.x, y: HEARTH.y + 1.05 };
export const hearthGlows = [
  { at: iso(HEARTH.x, HEARTH.y, 17), radius: 95, alpha: 0.85, rgb: "255,130,40" },
  { at: iso(HEARTH.x, HEARTH.y, 0), radius: 130, alpha: 0.5, rgb: "255,130,40", squash: 0.6 },
];

/** Hood fades as the Forge opens, or it would hide the bay behind. */
function hearth(ctx: Ctx, t: number, open: number) {
  const { x: ax, y: ay } = HEARTH;
  solid(ctx, ax - 0.65, ay - 0.6, 0, 1.3, 1.2, 17, "#8c4b36");
  ctx.strokeStyle = "rgba(0,0,0,.2)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let v = 5; v < 17; v += 5) {
    seg(ctx, iso(ax - 0.65, ay + 0.6, v), iso(ax + 0.65, ay + 0.6, v));
    seg(ctx, iso(ax + 0.65, ay - 0.6, v), iso(ax + 0.65, ay + 0.6, v));
  }
  ctx.stroke();
  const [cx, cy] = iso(ax, ay, 17);
  const coals = ctx.createRadialGradient(cx, cy, 2, cx, cy, 30);
  coals.addColorStop(0, `rgba(255,${200 + Math.floor(Math.sin(t * 12) * 30)},80,.95)`);
  coals.addColorStop(0.6, "rgba(220,70,20,.9)");
  coals.addColorStop(1, "rgba(60,20,10,.9)");
  fp(ctx, [iso(ax - 0.5, ay - 0.45, 17.1), iso(ax + 0.5, ay - 0.45, 17.1), iso(ax + 0.5, ay + 0.45, 17.1), iso(ax - 0.5, ay + 0.45, 17.1)], coals);
  for (let i = 0; i < 4; i++) {
    const fx = cx - 14 + i * 9;
    const h = 10 + Math.sin(t * 13 + i * 1.7) * 4;
    ctx.beginPath();
    ctx.moveTo(fx - 4, cy + 2);
    ctx.quadraticCurveTo(fx - 2, cy - h * 0.6, fx + Math.sin(t * 9 + i) * 2, cy - h);
    ctx.quadraticCurveTo(fx + 3, cy - h * 0.5, fx + 4, cy + 2);
    ctx.fillStyle = i % 2 ? "rgba(255,215,90,.9)" : "rgba(255,120,30,.85)";
    ctx.fill();
  }
  const hz = 40;
  ctx.save();
  ctx.globalAlpha = 1 - open * 0.75;
  fp(ctx, [iso(ax - 0.6, ay + 0.55, hz), iso(ax + 0.6, ay + 0.55, hz), iso(ax + 0.3, ay + 0.3, hz + 16), iso(ax - 0.3, ay + 0.3, hz + 16)], "#5b4a40", "rgba(0,0,0,.3)");
  fp(ctx, [iso(ax + 0.6, ay - 0.55, hz), iso(ax + 0.6, ay + 0.55, hz), iso(ax + 0.3, ay + 0.3, hz + 16), iso(ax + 0.3, ay - 0.3, hz + 16)], "#463830", "rgba(0,0,0,.3)");
  solid(ctx, ax - 0.3, ay - 0.3, hz + 16, 0.6, 0.6, FORGE_BODY.H - hz - 16, "#5b4a40");
  ctx.restore();
}

function trough(ctx: Ctx) {
  const { x: px, y: py } = TROUGH;
  solid(ctx, px - 0.25, py - 0.4, 0, 0.5, 0.8, 9, "#6b4a2b");
  fp(ctx, [iso(px - 0.2, py - 0.35, 9), iso(px + 0.2, py - 0.35, 9), iso(px + 0.2, py + 0.35, 9), iso(px - 0.2, py + 0.35, 9)], "#3e6f92");
}

function toolRack(ctx: Ctx, v: number) {
  const wall = faceX(FORGE_BODY.x + 0.03, v - 0.55);
  fp(ctx, [wall(0, 26), wall(1.1, 26), wall(1.1, 42), wall(0, 42)], "#6b4a2b", "rgba(0,0,0,.3)");
  ctx.strokeStyle = "#2e2e33";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let k = 0; k < 4; k++) seg(ctx, wall(0.15 + k * 0.27, 40), wall(0.15 + k * 0.27, 30));
  ctx.stroke();
  ctx.fillStyle = "#45454c";
  for (let k = 0; k < 4; k++) {
    const head = wall(0.15 + k * 0.27, 30);
    ctx.fillRect(head[0] - 3, head[1] - 1, 6, 3);
  }
}

function divider(ctx: Ctx, y: number) {
  const { x, w } = FORGE_BODY;
  ctx.strokeStyle = "rgba(50,35,20,.45)";
  ctx.lineWidth = 2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  seg(ctx, iso(x + 0.2, y), iso(x + w - 0.2, y));
  ctx.stroke();
  ctx.setLineDash([]);
}

function workGlow(ctx: Ctx, ax: number, ay: number) {
  const [cx, cy] = iso(ax, ay, 4);
  const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 46);
  glow.addColorStop(0, "rgba(255,150,50,.45)");
  glow.addColorStop(1, "rgba(255,150,50,0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(cx, cy, 46, 26, 0, 0, Math.PI * 2);
  ctx.fill();
}

const STATION_X = FORGE_BODY.x + 1.45;

function interior(ctx: Ctx, members: readonly Workshop[], look: ForgeLook) {
  floor(ctx, FORGE_BODY, STYLE);
  backWalls(ctx, FORGE_BODY, STYLE, look.lod);
  members.forEach((member, i) => {
    const { y0 } = forgeBay(i, members.length);
    const v = bayMiddle(i, members.length);
    if (!look.lod) toolRack(ctx, v);
    if (i > 0) divider(ctx, y0);
    fp(ctx, [iso(STATION_X - 0.85, v - 1.05), iso(STATION_X + 0.85, v - 1.05), iso(STATION_X + 0.85, v + 1.05), iso(STATION_X - 0.85, v + 1.05)], rgba(colorOf(member), 0.3), "rgba(240,200,120,.3)", 1);
  });
  const pieces = members.map((member, i) => {
    const v = bayMiddle(i, members.length);
    const hot = look.working.has(member.project);
    return {
      depth: STATION_X + v,
      draw: () => {
        if (hot) workGlow(ctx, STATION_X, v);
        instrument(ctx, instrumentOf(member), STATION_X, v, hot, look.seconds);
      },
    };
  });
  pieces.push({ depth: HEARTH.x + HEARTH.y, draw: () => hearth(ctx, look.seconds, look.open) }, { depth: TROUGH.x + TROUGH.y, draw: () => trough(ctx) });
  pieces.sort((a, b) => a.depth - b.depth).forEach((piece) => piece.draw());
}

function crown(ctx: Ctx, members: readonly Workshop[], lod: boolean) {
  const { x, w, H, rh } = FORGE_BODY;
  roof(ctx, FORGE_BODY, STYLE, ROOF, lod);
  for (const c of FORGE_CHIMNEYS) chimney(ctx, FORGE_BODY, c.x, c.y);
  members.forEach((member, i) => pennant(ctx, iso(x + w / 2, bayMiddle(i, members.length), H + rh), colorOf(member)));
}

function stationPlaque(ctx: Ctx, member: Workshop, v: number, alpha: number) {
  const [px, py] = iso(FORGE_BODY.x + 4.05, v);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `700 11px ${SIGN_FONT}`;
  const w = ctx.measureText(member.name).width + 24;
  const h = 18;
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath();
  ctx.roundRect(px - w / 2 + 1.5, py - h / 2 + 2.5, w, h, 5);
  ctx.fill();
  const board = ctx.createLinearGradient(0, py - h / 2, 0, py + h / 2);
  board.addColorStop(0, "#e9c56d");
  board.addColorStop(1, "#b68a34");
  ctx.fillStyle = board;
  ctx.beginPath();
  ctx.roundRect(px - w / 2, py - h / 2, w, h, 5);
  ctx.fill();
  ctx.strokeStyle = "#6b4a16";
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.fillStyle = colorOf(member);
  ctx.beginPath();
  ctx.arc(px - w / 2 + 8, py, 2.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3a2408";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(member.name, px + 4, py + 0.5);
  ctx.restore();
}

export function stationGlows(members: readonly Workshop[], working: ReadonlySet<string>): Pt[] {
  return members.flatMap((member, i) => (working.has(member.project) ? [iso(STATION_X, bayMiddle(i, members.length), 16)] : []));
}

export const leanToDepth = (at: { x: number; y: number }) => at.x + at.y;

/** Its roof fades as the Forge opens, or it would hide the plaques of the bays behind it. */
export function drawLeanTo(ctx: Ctx, at: { x: number; y: number }, hot: boolean, t: number, open: number) {
  const { x: ax, y: ay } = at;
  const wallX = FORGE_BODY.x + FORGE_BODY.w;
  anvil(ctx, ax, ay, hot, t);
  ctx.save();
  ctx.globalAlpha = 1 - open * 0.75;
  for (const py of [ay - 0.85, ay + 0.75]) solid(ctx, ax + 0.55, py, 0, 0.08, 0.08, 46, "#5a3b24");
  const eave = [iso(ax + 0.7, ay - 0.95, 46), iso(ax + 0.7, ay + 0.95, 46)] as const;
  const ridge = [iso(wallX, ay - 0.95, 56), iso(wallX, ay + 0.95, 56)] as const;
  fp(ctx, [ridge[1], eave[1], eave[0], ridge[0]], "#6e4a32", "rgba(0,0,0,.3)");
  ctx.strokeStyle = "rgba(0,0,0,.18)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let k = 1; k < 5; k++) seg(ctx, iso(wallX, ay - 0.95 + k * 0.38, 56), iso(ax + 0.7, ay - 0.95 + k * 0.38, 46));
  ctx.stroke();
  fp(ctx, [eave[0], eave[1], iso(ax + 0.7, ay + 0.95, 42), iso(ax + 0.7, ay - 0.95, 42)], "#4a3020");
  ctx.restore();
}

export function drawForge(ctx: Ctx, members: readonly Workshop[], look: ForgeLook) {
  const { x, w } = FORGE_BODY;
  const marked = members.findIndex((m) => m.project === look.selected);
  const hovered = members.findIndex((m) => m.project === look.hover);
  drawShell(ctx, FORGE_BODY, STYLE, { open: look.open, lit: look.lit, lod: look.lod, highlight: "none" }, {
    interior: () => interior(ctx, members, look),
    decorate: () => decorate(ctx, members, look),
    crown: () => crown(ctx, members, look.lod),
  });
  for (const [index, stroke, width] of [[hovered, "rgba(255,245,220,.85)", 2], [marked, "#f5c45e", 3]] as const) {
    if (index < 0) continue;
    const { y0, y1 } = forgeBay(index, members.length);
    const wallH = FORGE_BODY.H * (1 - look.open) + 9 * look.open;
    fp(ctx, [iso(x + w, y0, 0), iso(x + w, y1, 0), iso(x + w, y1, wallH), iso(x + w, y0, wallH)], null, stroke, width);
  }
  const plaques = Math.min(1, (look.open - 0.5) * 2);
  if (plaques > 0 && !look.lod) members.forEach((member, i) => stationPlaque(ctx, member, bayMiddle(i, members.length), plaques));
}

const SIGN_FONT = "system-ui, -apple-system, sans-serif";

export interface Station {
  workshop: Workshop;
  badges: Badge[];
}

const PILL_GAP = 8;
const BADGE_FONT = `650 9.5px ${SIGN_FONT}`;

function plaqueSize(ctx: Ctx, stations: readonly Station[], title: string) {
  ctx.font = BADGE_FONT;
  const marks = stations.map((s) => s.badges.map((b) => ctx.measureText(b.text).width + 8));
  ctx.font = `11px ${SIGN_FONT}`;
  const pills = stations.map(({ workshop }, i) => {
    const nameW = ctx.measureText(workshop.name).width;
    const badges = marks[i]!;
    const width = 10 + nameW + (badges.length ? 5 + badges.reduce((sum, b) => sum + b + 3, 0) - 3 : 0);
    return { name: workshop.name, color: colorOf(workshop), nameW, badges, width };
  });
  const row = pills.reduce((sum, p) => sum + p.width + PILL_GAP, 0) - PILL_GAP;
  ctx.font = `700 13px ${SIGN_FONT}`;
  return { pills, w: Math.max(row, ctx.measureText(title).width) + 22, h: 44 };
}

/** The board and its hangers, in the same screen pixels `drawPlaque` paints them. */
export function plaqueBox(ctx: Ctx, stations: readonly Station[], title: string, anchor: Pt): Box {
  const { w, h } = plaqueSize(ctx, stations, title);
  return { left: anchor[0] - w / 2, top: anchor[1] - 2, width: w + 2, height: h + 8 + 3 };
}

const PILL_ROW = 39;

/** Must match where `drawPlaque` paints each pill, or clicks land beside it. */
export function plaquePills(ctx: Ctx, stations: readonly Station[], title: string, anchor: Pt): { box: Box; workshop: Workshop }[] {
  const { pills, w } = plaqueSize(ctx, stations, title);
  let at = anchor[0] - w / 2 + 11;
  return pills.map((p, i) => {
    const box = { left: at - 3, top: anchor[1] + PILL_ROW - 8, width: p.width + 6, height: 16 };
    at += p.width + PILL_GAP;
    return { box, workshop: stations[i]!.workshop };
  });
}

export function drawPlaque(ctx: Ctx, stations: readonly Station[], title: string, anchor: Pt) {
  ctx.save();
  ctx.translate(anchor[0], anchor[1]);
  const { pills, w, h } = plaqueSize(ctx, stations, title);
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
  let at = bx + 11;
  pills.forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(at + 3, PILL_ROW, 3, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.font = `11px ${SIGN_FONT}`;
    ctx.fillStyle = PLAQUE_INK.names;
    ctx.fillText(p.name, at + 10, PILL_ROW);
    let x = at + 10 + p.nameW + 5;
    ctx.font = BADGE_FONT;
    stations[i]!.badges.forEach((badge, k) => {
      const [bg, fg] = BADGE_COLORS[badge.tone];
      ctx.beginPath();
      ctx.roundRect(x, PILL_ROW - 6.5, p.badges[k]!, 13, 6.5);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.fillText(badge.text, x + 4, PILL_ROW + 0.5);
      x += p.badges[k]! + 3;
    });
    at += p.width + PILL_GAP;
  });
  ctx.restore();
}
