import type { Badge, BadgeTone, Tag } from "../../model/plates";
import type { ContextTrack } from "../../model/contextbar";

type Ctx = CanvasRenderingContext2D;

/** The same "needs you" red Tenaza's context bar uses past the threshold. */
export const NEEDS_YOU = "#e5484d";

const FONT = "system-ui, sans-serif";
const BADGE_COLORS: Record<BadgeTone, [string, string]> = {
  tickets: ["#e9dcc0", "#3a2a1b"],
  pass: ["#1f4d2f", "#9ff0bf"],
  fail: ["#5a1f19", "#ffb2a8"],
  pending: ["#4d3a12", "#ffd67a"],
  none: ["#4d3a12", "#ffd67a"],
  more: ["#4a3a2c", "#e9dcc0"],
};

function card(ctx: Ctx, left: number, top: number, w: number, h: number, stripe: string) {
  ctx.beginPath();
  ctx.roundRect(left + 1, top + 1.5, w, h, 5);
  ctx.fillStyle = "rgba(0,0,0,.3)";
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 5);
  ctx.fillStyle = "rgba(24,17,12,.88)";
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = stripe;
  ctx.fillRect(left, top, 5, h);
  ctx.restore();
}

export function drawWorkshopPlate(ctx: Ctx, name: string, color: string, badges: Badge[], cx: number, bottom: number) {
  const h = 26;
  ctx.font = `700 13px ${FONT}`;
  const nameW = ctx.measureText(name).width;
  ctx.font = `650 10.5px ${FONT}`;
  const pills = badges.map((b) => ctx.measureText(b.text).width + 12);
  const w = 24 + nameW + pills.reduce((sum, p) => sum + p + 5, 0) + (badges.length ? 0 : 4);
  const left = cx - w / 2;
  const top = bottom - h;
  card(ctx, left, top, w, h, color);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.beginPath();
  ctx.arc(left + 16, top + h / 2, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.font = `700 13px ${FONT}`;
  ctx.fillStyle = "#f7ecd6";
  ctx.fillText(name, left + 24, top + h / 2 + 0.5);
  let x = left + 24 + nameW + 8;
  ctx.font = `650 10.5px ${FONT}`;
  badges.forEach((badge, i) => {
    const [bg, fg] = BADGE_COLORS[badge.tone];
    ctx.beginPath();
    ctx.roundRect(x, top + 5, pills[i]!, 16, 8);
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.fillStyle = fg;
    ctx.fillText(badge.text, x + 6, top + h / 2 + 0.5);
    x += pills[i]! + 5;
  });
}

const BAR_PAD = 9.5;

export function drawTag(ctx: Ctx, tag: Tag, track: ContextTrack | undefined, color: string, waiting: boolean, cx: number, bottom: number) {
  const h = track ? 24 : 17;
  ctx.font = `700 10.5px ${FONT}`;
  const ticketW = ctx.measureText(tag.ticket).width;
  ctx.font = `500 10.5px ${FONT}`;
  const projectText = ` · ${tag.project}`;
  const projectW = ctx.measureText(projectText).width;
  ctx.font = `700 9.5px ${FONT}`;
  const tokensW = tag.tokens === undefined ? 0 : ctx.measureText(tag.tokens).width + 8;
  const w = BAR_PAD + ticketW + projectW + tokensW + 6;
  const left = cx - w / 2;
  const top = bottom - h;
  card(ctx, left, top, w, h, color);

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.font = `700 10.5px ${FONT}`;
  ctx.fillStyle = "#fff8ea";
  ctx.fillText(tag.ticket, left + BAR_PAD, top + 8);
  ctx.font = `500 10.5px ${FONT}`;
  ctx.fillStyle = "#cdb99a";
  ctx.fillText(projectText, left + BAR_PAD + ticketW, top + 8);
  if (tag.tokens !== undefined) {
    ctx.font = `700 9.5px ${FONT}`;
    ctx.textAlign = "right";
    ctx.fillStyle = tag.flagged ? NEEDS_YOU : "#6fb46f";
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
    ctx.fillStyle = NEEDS_YOU;
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = `800 12px ${FONT}`;
    ctx.textAlign = "center";
    ctx.fillText("!", x, y + 0.5);
  }
}

export function drawCluster(ctx: Ctx, text: string, colors: readonly string[], cx: number, bottom: number) {
  const h = 22;
  ctx.font = `700 11px ${FONT}`;
  const textW = ctx.measureText(text).width;
  const dots = colors.length * 8.5 + 3;
  const w = 16 + dots + textW + 6;
  const left = cx - w / 2;
  const top = bottom - h;
  ctx.beginPath();
  ctx.roundRect(left + 1, top + 2, w, h, 11);
  ctx.fillStyle = "rgba(0,0,0,.32)";
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(left, top, w, h, 11);
  ctx.fillStyle = "rgba(30,22,15,.95)";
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
  ctx.fillStyle = "#fff4dc";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(text, x + 3, top + h / 2 + 0.5);
}
