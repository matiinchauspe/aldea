import type { Badge, BadgeTone, Tag } from "../../model/plates";
import type { ContextTrack } from "../../model/contextbar";
import type { Arrow } from "./edge";
import type { Box } from "./declutter";
import { PLAQUE_INK } from "./forge";

type Ctx = CanvasRenderingContext2D;

/** The same "needs you" red Tenaza's context bar uses past the threshold. */
export const NEEDS_YOU = "#e5484d";

/** Behind white text: `NEEDS_YOU` itself is too light for it. */
export const NEEDS_YOU_FILL = "#c4262d";

const FONT = "system-ui, sans-serif";
const CARD = "rgba(24,17,12,.88)";
const CLUSTER_CARD = "rgba(30,22,15,.95)";
const TAG_INK = { ticket: "#fff8ea", project: "#cdb99a", tokens: "#6fb46f", flagged: "#ff7b7f", bang: "#ffffff" };
const CLUSTER_INK = "#fff4dc";
/**
 * A place name lettered on the ground. Clouds can drift under it, so its halo is judged over white,
 * which is why it is darker than the prototype's.
 */
export const CAPTION = { fg: "#fff4dc", halo: "rgba(40,25,10,.75)" };

const BADGE_COLORS: Record<BadgeTone, [string, string]> = {
  tickets: ["#e9dcc0", "#3a2a1b"],
  pass: ["#1f4d2f", "#9ff0bf"],
  fail: ["#5a1f19", "#ffb2a8"],
  pending: ["#4d3a12", "#ffd67a"],
  none: ["#4d3a12", "#ffd67a"],
  more: ["#4a3a2c", "#e9dcc0"],
};

/** Every text colour a label draws and the colour it sits on, so one test can hold them all to WCAG AA. */
export const LABEL_PAIRS: { name: string; fg: string; bg: string; translucent?: boolean }[] = [
  { name: "tag ticket", fg: TAG_INK.ticket, bg: CARD, translucent: true },
  { name: "tag project", fg: TAG_INK.project, bg: CARD, translucent: true },
  { name: "tag tokens", fg: TAG_INK.tokens, bg: CARD, translucent: true },
  { name: "tag tokens flagged", fg: TAG_INK.flagged, bg: CARD, translucent: true },
  { name: "waiting mark", fg: TAG_INK.bang, bg: NEEDS_YOU_FILL },
  { name: "cluster", fg: CLUSTER_INK, bg: CLUSTER_CARD, translucent: true },
  { name: "place caption", fg: CAPTION.fg, bg: CAPTION.halo, translucent: true },
  ...[PLAQUE_INK.boardTop, PLAQUE_INK.boardBottom].flatMap((bg) => [
    { name: `workshop name on ${bg}`, fg: PLAQUE_INK.title, bg },
    { name: `workshop source on ${bg}`, fg: PLAQUE_INK.names, bg },
  ]),
  ...Object.entries(BADGE_COLORS).map(([tone, [bg, fg]]) => ({ name: `badge ${tone}`, fg, bg })),
];

function card(ctx: Ctx, left: number, top: number, w: number, h: number, stripe: string) {
  ctx.beginPath();
  ctx.roundRect(left + 1, top + 1.5, w, h, 5);
  ctx.fillStyle = "rgba(0,0,0,.3)";
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 5);
  ctx.fillStyle = CARD;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = stripe;
  ctx.fillRect(left, top, 5, h);
  ctx.restore();
}

export interface WorkshopSign {
  name: string;
  color: string;
  badges: Badge[];
  /** The ticket-source line, drawn only when the plate is close enough to read it. */
  source?: string;
}

const SIGN_DROP = 6;
const HANGER_RISE = 2;

function measureSign(ctx: Ctx, sign: WorkshopSign) {
  ctx.font = `700 13px ${FONT}`;
  const nameW = ctx.measureText(sign.name).width;
  ctx.font = `650 10.5px ${FONT}`;
  const pills = sign.badges.map((b) => ctx.measureText(b.text).width + 12);
  ctx.font = `11px ${FONT}`;
  const sourceW = sign.source === undefined ? 0 : ctx.measureText(sign.source).width;
  const row = nameW + (pills.length ? 8 : 0) + pills.reduce((sum, p) => sum + p + 5, 0) - (pills.length ? 5 : 0);
  return { w: Math.max(row, sourceW) + 32, h: sign.source === undefined ? 29 : 44, nameW, pills };
}

/** `ax, ay` is the workshop's front ground corner: the sign hangs below it, so it never covers the building. */
export function workshopBox(ctx: Ctx, sign: WorkshopSign, ax: number, ay: number): Box {
  const { w, h } = measureSign(ctx, sign);
  return { left: ax - w / 2, top: ay - HANGER_RISE, width: w + 2, height: HANGER_RISE + SIGN_DROP + h + 3 };
}

export function drawWorkshopPlate(ctx: Ctx, sign: WorkshopSign, ax: number, ay: number) {
  const { w, h, nameW, pills } = measureSign(ctx, sign);
  const left = ax - w / 2;
  const top = ay + SIGN_DROP;
  ctx.strokeStyle = "#3a2617";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(left + 14, top);
  ctx.lineTo(left + 18, ay - HANGER_RISE);
  ctx.moveTo(left + w - 14, top);
  ctx.lineTo(left + w - 18, ay - HANGER_RISE);
  ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath();
  ctx.roundRect(left + 2, top + 3, w, h, 7);
  ctx.fill();
  const grad = ctx.createLinearGradient(0, top, 0, top + h);
  grad.addColorStop(0, PLAQUE_INK.boardTop);
  grad.addColorStop(1, PLAQUE_INK.boardBottom);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 7);
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = sign.color;
  ctx.fillRect(left, top, 5, h);
  ctx.restore();
  ctx.strokeStyle = "#1b120c";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.beginPath();
  ctx.arc(left + 14, top + 14.5, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = sign.color;
  ctx.fill();
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = PLAQUE_INK.title;
  ctx.fillText(sign.name, left + 21, top + 15);
  let x = left + 21 + nameW + 8;
  ctx.font = `650 10.5px ${FONT}`;
  sign.badges.forEach((badge, i) => {
    const [bg, fg] = BADGE_COLORS[badge.tone];
    ctx.beginPath();
    ctx.roundRect(x, top + 7, pills[i]!, 16, 8);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.fillText(badge.text, x + 6, top + 15.5);
    x += pills[i]! + 5;
  });
  if (sign.source !== undefined) {
    ctx.font = `11px ${FONT}`;
    ctx.fillStyle = PLAQUE_INK.names;
    ctx.fillText(sign.source, left + 15, top + 33);
  }
}

const BAR_PAD = 9.5;
/** The waiting mark hangs off the tag's right edge: its centre 11px out, 8px wide either side. */
const BANG_REACH = 19;

function measureTag(ctx: Ctx, tag: Tag, track: ContextTrack | undefined) {
  const h = track ? 24 : 17;
  ctx.font = `700 10.5px ${FONT}`;
  const ticketW = ctx.measureText(tag.ticket).width;
  ctx.font = `500 10.5px ${FONT}`;
  const projectText = ` · ${tag.project}`;
  const projectW = ctx.measureText(projectText).width;
  ctx.font = `700 9.5px ${FONT}`;
  const tokensW = tag.tokens === undefined ? 0 : ctx.measureText(tag.tokens).width + 8;
  return { h, ticketW, projectText, w: BAR_PAD + ticketW + projectW + tokensW + 6 };
}

export function tagBox(ctx: Ctx, tag: Tag, track: ContextTrack | undefined, waiting: boolean, cx: number, bottom: number): Box {
  const { w, h } = measureTag(ctx, tag, track);
  return { left: cx - w / 2, top: bottom - h, width: w + (waiting ? BANG_REACH : 0), height: h };
}

export function drawTag(ctx: Ctx, tag: Tag, track: ContextTrack | undefined, color: string, waiting: boolean, cx: number, bottom: number) {
  const { w, h, ticketW, projectText } = measureTag(ctx, tag, track);
  const left = cx - w / 2;
  const top = bottom - h;
  card(ctx, left, top, w, h, color);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 10.5px ${FONT}`;
  ctx.fillStyle = TAG_INK.ticket;
  ctx.fillText(tag.ticket, left + BAR_PAD, top + 8);
  ctx.font = `500 10.5px ${FONT}`;
  ctx.fillStyle = TAG_INK.project;
  ctx.fillText(projectText, left + BAR_PAD + ticketW, top + 8);
  if (tag.tokens !== undefined) {
    ctx.font = `700 9.5px ${FONT}`;
    ctx.textAlign = "right";
    ctx.fillStyle = tag.flagged ? TAG_INK.flagged : TAG_INK.tokens;
    ctx.fillText(tag.tokens, left + w - 6, top + 8);
    ctx.textAlign = "left";
  }

  if (track) {
    const barW = w - BAR_PAD - 6;
    const cell = barW / track.cells;
    const y = top + 15;
    for (let i = 0; i < track.cells; i++) {
      const over = i >= track.thresholdCell;
      const filled = over ? i - track.thresholdCell < track.overFilled : i < track.beforeFilled;
      ctx.fillStyle = filled ? (over ? NEEDS_YOU : "#6fb46f") : "rgba(243,234,217,.18)";
      ctx.fillRect(left + BAR_PAD + i * cell + 0.35, y, cell - 0.7, 4.5);
    }
    ctx.fillStyle = "#f5c45e";
    ctx.fillRect(left + BAR_PAD + track.thresholdCell * cell - 0.7, y - 2, 1.4, 8.5);
  }

  if (waiting) {
    const x = left + w + 11;
    const y = top + 9;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fillStyle = NEEDS_YOU_FILL;
    ctx.fill();
    ctx.fillStyle = TAG_INK.bang;
    ctx.font = `800 12px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("!", x, y + 0.5);
  }
}

function measureCluster(ctx: Ctx, text: string, colors: readonly string[]) {
  ctx.font = `700 11px ${FONT}`;
  const textW = ctx.measureText(text).width;
  return { w: 16 + colors.length * 8.5 + 3 + textW + 6, h: 22 };
}

export function clusterBox(ctx: Ctx, text: string, colors: readonly string[], cx: number, bottom: number): Box {
  const { w, h } = measureCluster(ctx, text, colors);
  return { left: cx - w / 2, top: bottom - h, width: w, height: h };
}

export function drawCaption(ctx: Ctx, text: string, x: number, y: number) {
  ctx.font = `650 italic 12px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.lineJoin = "round";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = CAPTION.halo;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = CAPTION.fg;
  ctx.fillText(text, x, y);
}

export function drawCluster(ctx: Ctx, text: string, colors: readonly string[], cx: number, bottom: number) {
  const { w, h } = measureCluster(ctx, text, colors);
  const left = cx - w / 2;
  const top = bottom - h;
  ctx.beginPath();
  ctx.roundRect(left + 1, top + 2, w, h, 11);
  ctx.fillStyle = "rgba(0,0,0,.32)";
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 11);
  ctx.fillStyle = CLUSTER_CARD;
  ctx.fill();
  ctx.strokeStyle = "rgba(245,196,94,.6)";
  ctx.lineWidth = 1.3;
  ctx.stroke();
  let x = left + 10;
  colors.forEach((color) => {
    ctx.beginPath();
    ctx.arc(x + 3.5, top + h / 2, 3.7, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,.4)";
    ctx.lineWidth = 0.8;
    ctx.stroke();
    x += 8.5;
  });
  ctx.fillStyle = CLUSTER_INK;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, x + 3, top + h / 2 + 0.5);
}

export const ARROW_R = 14;
const ARROW_PULSE_MS = 1400;

/** Parked on the screen's edge, pointing at an apprentice that waits on you off-screen. `still` freezes the pulse. */
export function drawArrow(ctx: Ctx, arrow: Arrow, now: number, still: boolean) {
  const pulse = still ? 0.4 : (now % ARROW_PULSE_MS) / ARROW_PULSE_MS;
  ctx.save();
  ctx.translate(arrow.x, arrow.y);
  ctx.beginPath();
  ctx.arc(0, 0, ARROW_R + pulse * 12, 0, Math.PI * 2);
  ctx.strokeStyle = NEEDS_YOU;
  ctx.globalAlpha = 1 - pulse;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(0, 0, ARROW_R, 0, Math.PI * 2);
  ctx.fillStyle = NEEDS_YOU_FILL;
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.save();
  ctx.rotate(arrow.angle);
  ctx.beginPath();
  ctx.moveTo(7, 0);
  ctx.lineTo(-4, -6.5);
  ctx.lineTo(-4, 6.5);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
  if (arrow.count > 1) {
    // On the side facing the view, so the count never leaves the screen at the edge.
    const text = String(arrow.count);
    ctx.font = "700 11px system-ui, sans-serif";
    const w = ctx.measureText(text).width + 12;
    ctx.translate(-Math.cos(arrow.angle) * (ARROW_R + 14), -Math.sin(arrow.angle) * (ARROW_R + 14));
    ctx.beginPath();
    ctx.roundRect(-w / 2, -9, w, 18, 9);
    ctx.fillStyle = NEEDS_YOU_FILL;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, 0, 0.5);
  }
  ctx.restore();
}
