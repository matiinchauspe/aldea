import { shade, TRIBELESS, tribeCloth } from "./colors";
import { drawHandCart, ell, limb, loadAcross, loadBehind, loadSide, OUTLINE, reach, rr, toolShape } from "./gear";
import type { Pt } from "./iso";
import { IRON, tone, type Look, type Tone } from "./look";
import type { Dir, Pose } from "./pose";

type Ctx = CanvasRenderingContext2D;
type View = "front" | "side" | "back";

const BOOT_SHADE = "#1a130d";
const BRASS = "#c9a043";
const BASE = 1.1;
const UPPER = 6.4;
const LOWER = 6;
const SIDE_DEPTH = 0.72;
/** Loads and arm targets were authored for this torso height; `th` differs per dwarf, so they shift by the difference. */
const LOAD_TORSO = 19.5;

interface Own {
  cloth: string;
  dark: string;
  light: string;
}
const owns = new Map<string, Own>();
function ownOf(color: string): Own {
  let o = owns.get(color);
  if (!o) {
    const cloth = color === TRIBELESS ? TRIBELESS : tribeCloth(color);
    o = { cloth, dark: shade(color, 0.68), light: shade(cloth, 1.22) };
    owns.set(color, o);
  }
  return o;
}

export interface Figure {
  look: Look;
  /** The workshop's colour: it dyes only the belt, the headgear band and the belt's knot tails. */
  color: string;
  pose: Pose;
  dir: Dir;
  /** Seconds, already offset by the apprentice's phase, for the flutter and the wave. */
  clock: number;
  /** The figure cannot know where the water is, so the scene says where the bobber lands. */
  target?: Pt;
  pit?: boolean;
  /**
   * Lamp positions, pushed as device-pixel x, y pairs, for a glow drawn after the night tint: a glow
   * drawn with the figure would be tinted dark with it. Left out by day, so nothing is collected.
   */
  glows?: number[];
}

function faceFront(ctx: Ctx, d: Look, cx: number, cy: number) {
  const R = d.R;
  ell(ctx, cx - R + 0.2, cy + 1, 1.7, 2.4, d.skinShade);
  ell(ctx, cx + R - 0.2, cy + 1, 1.7, 2.4, d.skinShade);
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = d.skin;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,.1)";
  ctx.beginPath();
  ctx.arc(cx + 2, cy + 1, R - 1, -0.4, 1.9);
  ctx.fill();
  ctx.fillStyle = "#2a1a10";
  ctx.fillRect(cx - 3.4, cy - 0.2, 1.6, 1.8);
  ctx.fillRect(cx + 1.8, cy - 0.2, 1.6, 1.8);
  const bush = d.elder ? 0.9 : 0;
  ctx.fillStyle = d.brow;
  ctx.beginPath();
  ctx.moveTo(cx - 5.6 - bush, cy - 3.1 - bush);
  ctx.lineTo(cx - 1.1, cy - 2.2);
  ctx.lineTo(cx - 1.1, cy - 0.8);
  ctx.lineTo(cx - 5.6, cy - 1.5);
  ctx.closePath();
  ctx.moveTo(cx + 5.6 + bush, cy - 3.1 - bush);
  ctx.lineTo(cx + 1.1, cy - 2.2);
  ctx.lineTo(cx + 1.1, cy - 0.8);
  ctx.lineTo(cx + 5.6, cy - 1.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(215,110,90,.32)";
  ctx.fillRect(cx - 5.8, cy + 1.8, 2.4, 1.6);
  ctx.fillRect(cx + 3.4, cy + 1.8, 2.4, 1.6);
}

function faceSide(ctx: Ctx, d: Look, cx: number, cy: number) {
  const R = d.R;
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = d.skin;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ell(ctx, cx - 1.2, cy + 1.2, 1.8, 2.4, d.skinShade);
  ctx.fillStyle = "#2a1a10";
  ctx.fillRect(cx + 2.8, cy - 0.2, 1.7, 1.9);
  ctx.fillStyle = d.brow;
  const bush = d.elder ? 0.9 : 0;
  ctx.beginPath();
  ctx.moveTo(cx + 1.2, cy - 2.8 - bush);
  ctx.lineTo(cx + R - 0.2 + bush, cy - 2.2);
  ctx.lineTo(cx + R - 0.6, cy - 0.9);
  ctx.lineTo(cx + 1.4, cy - 1.4);
  ctx.closePath();
  ctx.fill();
}

function hairTop(ctx: Ctx, d: Look, cx: number, cy: number, view: View) {
  const R = d.R;
  const h = d.hair;
  if (d.hairStyle === 0) {
    ctx.fillStyle = h.c;
    if (view === "front") {
      ell(ctx, cx - R + 0.6, cy + 0.2, 2, 3.2, h.c);
      ell(ctx, cx + R - 0.6, cy + 0.2, 2, 3.2, h.c);
      ell(ctx, cx - 2, cy - R + 2.6, 2.4, 1.3, "rgba(255,255,255,.35)");
    } else if (view === "side") {
      ell(ctx, cx - R + 1.8, cy + 0.6, 2.6, 3.4, h.c);
      ell(ctx, cx + 0.5, cy - R + 2.4, 2.4, 1.3, "rgba(255,255,255,.35)");
    } else {
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2.4, R - 0.4, 3.4, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }
  ctx.fillStyle = h.c;
  ctx.beginPath();
  if (view === "back") ctx.arc(cx, cy - 0.3, R + 0.3, 0, Math.PI * 2);
  else if (view === "side") {
    ctx.arc(cx - 0.8, cy - 0.9, R + 0.3, Math.PI * 0.78, Math.PI * 2.04);
    ctx.lineTo(cx - 1.5, cy);
  } else ctx.arc(cx, cy - 1.4, R + 0.4, Math.PI, Math.PI * 2);
  ctx.fill();
  if (d.hairStyle === 2) {
    if (view === "back") rr(ctx, cx - R + 0.4, cy, 2 * R - 0.8, R + 5, [0, 0, 4, 4]);
    else if (view === "side") rr(ctx, cx - R - 0.8, cy - 2, 4.6, R + 6, [2, 1, 3, 3]);
    else {
      rr(ctx, cx - R - 0.8, cy - 1.5, 3, R + 3, 1.5);
      ctx.fill();
      rr(ctx, cx + R - 2.2, cy - 1.5, 3, R + 3, 1.5);
    }
    ctx.fill();
  } else if (d.hairStyle === 3) {
    if (view === "back") braid(ctx, cx, cy + 2, cy + R + 9, 3.6, h, d.ring);
    else if (view === "side") braid(ctx, cx - R + 0.5, cy + 1, cy + R + 7, 3.2, h, d.ring);
  }
}

function braid(ctx: Ctx, x: number, y0: number, y1: number, w: number, t: Tone, ring?: string, lean = 0) {
  const n = Math.max(2, Math.round((y1 - y0) / 2.6));
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.7;
  for (let i = 0; i < n; i++) {
    const k = i / n;
    const y = y0 + (y1 - y0) * k;
    ctx.beginPath();
    ctx.ellipse(x + lean * k + (i % 2 ? 0.5 : -0.5), y, w / 2, 1.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 ? t.c : t.l;
    ctx.fill();
    ctx.stroke();
  }
  if (ring) {
    ctx.fillStyle = ring;
    rr(ctx, x + lean - w / 2 - 0.3, y1 - 0.6, w + 0.6, 2, 0.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = t.c;
    ctx.beginPath();
    ctx.moveTo(x + lean - w / 2 + 0.3, y1 + 1.4);
    ctx.lineTo(x + lean, y1 + 4);
    ctx.lineTo(x + lean + w / 2 - 0.3, y1 + 1.4);
    ctx.closePath();
    ctx.fill();
  }
}

function beardFront(ctx: Ctx, d: Look, cx: number, cy: number) {
  const R = d.R;
  const L = d.len;
  const b = d.beard;
  const top = cy + 0.6;
  const chin = cy + R;
  const half = R - 0.6 + d.spread;
  const cuff = d.cuff ? d.ring : undefined;
  ctx.fillStyle = b.c;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  const base = (l: number) => {
    ctx.beginPath();
    ctx.moveTo(cx - R + 0.4, top);
    ctx.quadraticCurveTo(cx - R - 0.6, chin + l, cx, chin + l);
    ctx.quadraticCurveTo(cx + R + 0.6, chin + l, cx + R - 0.4, top);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  switch (d.style) {
    case "fork":
      ctx.beginPath();
      ctx.moveTo(cx - R + 0.4, top);
      ctx.quadraticCurveTo(cx - half - 1, chin + L * 0.2, cx - 4.2, chin + L);
      ctx.lineTo(cx - 0.6, chin + L * 0.58);
      ctx.lineTo(cx + 0.6, chin + L * 0.58);
      ctx.lineTo(cx + 4.2, chin + L);
      ctx.quadraticCurveTo(cx + half + 1, chin + L * 0.2, cx + R - 0.4, top);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case "flow":
      ctx.beginPath();
      ctx.moveTo(cx - R + 0.4, top);
      ctx.quadraticCurveTo(cx - half, chin + L * 0.45, cx - 1.8, chin + L);
      ctx.quadraticCurveTo(cx, chin + L + 1.6, cx + 1.8, chin + L);
      ctx.quadraticCurveTo(cx + half, chin + L * 0.45, cx + R - 0.4, top);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case "bush":
      ctx.beginPath();
      ctx.moveTo(cx - R - 0.2, top - 1.2);
      ctx.quadraticCurveTo(cx - half - 2.2, chin + L + 0.5, cx, chin + L + 1);
      ctx.quadraticCurveTo(cx + half + 2.2, chin + L + 0.5, cx + R + 0.2, top - 1.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case "braid":
      base(2.6);
      braid(ctx, cx, chin + 1.5, chin + L, 4.4, b, cuff);
      break;
    case "twin":
      base(2.6);
      braid(ctx, cx - 3.3, chin + 0.8, chin + L, 3.6, b, cuff, -1.2);
      braid(ctx, cx + 3.3, chin + 0.8, chin + L, 3.6, b, cuff, 1.2);
      break;
    case "chops":
      ctx.beginPath();
      for (const s of [-1, 1]) {
        ctx.moveTo(cx + s * (R - 0.2), cy - 1.2);
        ctx.quadraticCurveTo(cx + s * (R + 1.6), cy + R, cx + s * (R - 3.4), cy + R + 1.4);
        ctx.lineTo(cx + s * 3, cy + 4);
        ctx.lineTo(cx + s * (R - 1.6), cy - 1.2);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
      break;
  }
  if (L > 7 && (d.style === "fork" || d.style === "flow")) {
    ctx.strokeStyle = b.s;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(cx - 2.2, chin);
    ctx.lineTo(cx - 2.8, chin + L * 0.62);
    ctx.moveTo(cx + 2.2, chin);
    ctx.lineTo(cx + 2.8, chin + L * 0.62);
    ctx.stroke();
  }
  // Light tone, so it reads over the beard under it.
  ctx.fillStyle = b.l;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy + 2.6);
  ctx.quadraticCurveTo(cx - 3.6, cy + 2.2, cx - 6, cy + 6);
  ctx.quadraticCurveTo(cx - 3.2, cy + 4.8, cx, cy + 4.5);
  ctx.quadraticCurveTo(cx + 3.2, cy + 4.8, cx + 6, cy + 6);
  ctx.quadraticCurveTo(cx + 3.6, cy + 2.2, cx, cy + 2.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ell(ctx, cx, cy + 1.9, 2.5, 2.1, d.nose);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 1.9, 2.5, 2.1, 0, 0, Math.PI * 2);
  ctx.stroke();
  ell(ctx, cx - 0.8, cy + 1.2, 0.8, 0.6, "rgba(255,255,255,.4)");
}

function beardSide(ctx: Ctx, d: Look, cx: number, cy: number) {
  const R = d.R;
  const L = d.len;
  const b = d.beard;
  const chin = cy + R;
  const fwd = d.spread * 0.6;
  const cuff = d.cuff ? d.ring : undefined;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  const mass = (l: number, pointy: boolean) => {
    ctx.fillStyle = b.c;
    ctx.beginPath();
    ctx.moveTo(cx - 2, cy + 0.4);
    ctx.lineTo(cx + R - 1, cy + 2.4);
    ctx.quadraticCurveTo(cx + R + 1.4 + fwd, chin + l * 0.3, cx + R - 0.6 + (pointy ? 0.8 : 0), chin + l);
    ctx.quadraticCurveTo(cx + 1.2, chin + l * 0.55, cx - 2.4, cy + R * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  };
  if (d.style === "twin") braid(ctx, cx + R - 4.4, chin, chin + L, 3.4, tone(b.s), cuff, -0.8);
  switch (d.style) {
    case "braid":
    case "twin":
      mass(2.4, false);
      braid(ctx, cx + R - 2.2, chin + 0.5, chin + L, 3.8, b, cuff, 0.8);
      break;
    case "chops":
      ctx.fillStyle = b.c;
      ctx.beginPath();
      ctx.moveTo(cx - 1.6, cy - 1.4);
      ctx.quadraticCurveTo(cx - 2.2, cy + R + 0.6, cx + 2.4, cy + R);
      ctx.lineTo(cx + R - 1.6, cy + 3.4);
      ctx.lineTo(cx + 1.2, cy - 1.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      break;
    case "bush":
      mass(L + 0.6, false);
      break;
    default:
      mass(L, d.style === "fork");
  }
  ell(ctx, cx + R - 1.8, cy + 3.8, 3, 1.5, b.l);
  ell(ctx, cx + R - 0.2, cy + 1.7, 2.6, 2.3, d.nose);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.ellipse(cx + R - 0.2, cy + 1.7, 2.6, 2.3, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function pushGlow(ctx: Ctx, x: number, y: number, glows: number[]) {
  const m = ctx.getTransform();
  glows.push(m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
}

function lamp(ctx: Ctx, x: number, y: number, candle: boolean, clock: number, glows?: number[]) {
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.7;
  if (candle) {
    ctx.fillStyle = "#efe6c8";
    rr(ctx, x - 1.1, y - 4.6, 2.2, 4.8, 0.6);
    ctx.fill();
    ctx.stroke();
    const flick = Math.sin(clock * 13) * 0.3;
    ell(ctx, x, y - 6.4 + flick * 0.3, 1.2, 2 + flick, "#ffcf4a");
    ell(ctx, x, y - 6, 0.6, 1.1, "#fff6d0");
  } else {
    ctx.fillStyle = BRASS;
    rr(ctx, x - 2.4, y - 2.6, 4.8, 4.2, 1.2);
    ctx.fill();
    ctx.stroke();
    ell(ctx, x, y - 0.5, 1.5, 1.5, "#fff3b0");
  }
  if (glows) pushGlow(ctx, x, candle ? y - 6 : y - 0.5, glows);
}

function pitGear(ctx: Ctx, f: Figure, cx: number, cy: number, view: View) {
  const d = f.look;
  const R = d.R;
  const g = d.pitTone;
  const hx = cx + (view === "side" ? 0.5 : 0);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  ctx.fillStyle = g.c;
  ctx.beginPath();
  ctx.arc(hx, cy - 1.6, R + 1, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  const helm = d.pit === "pothelm";
  if (helm) {
    ctx.strokeStyle = g.l;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(hx, cy - 1.6, R - 1.2, Math.PI * 1.15, Math.PI * 1.55);
    ctx.stroke();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.8;
  }
  ctx.fillStyle = ownOf(f.color).cloth;
  ctx.fillRect(hx - R - 1, cy - 4, (R + 1) * 2, 2.3);
  ctx.fillStyle = g.s;
  if (view === "front") rr(ctx, hx - R + 0.4, cy - 2.2, 2 * R - 0.8, 1.9, 1);
  else if (view === "side") rr(ctx, hx + 2, cy - 2.6, 8.6, 2, 1);
  if (view !== "back") {
    ctx.fill();
    ctx.stroke();
  }
  if (helm) {
    ctx.fillStyle = g.l;
    for (const x of [-4.5, 0, 4.5]) ctx.fillRect(hx + x - 0.5, cy - 3.4, 1, 1);
  }
  const candle = d.pit === "candle";
  if (view === "front") lamp(ctx, hx, cy - R + 0.4, candle, f.clock, f.glows);
  else if (view === "side") lamp(ctx, hx + R - 1.4, cy - R + 1.6, candle, f.clock, f.glows);
}

function headgear(ctx: Ctx, f: Figure, cx: number, cy: number, view: View) {
  const d = f.look;
  if (f.pit && d.pit) {
    pitGear(ctx, f, cx, cy, view);
    return;
  }
  const R = d.R;
  const g = d.headTone;
  const own = ownOf(f.color);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  if (d.head === "helm") {
    ctx.fillStyle = g.c;
    ctx.beginPath();
    ctx.arc(cx + (view === "side" ? 0.4 : 0), cy - 1.2, R + 0.8, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.45)";
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx, cy - 1.2, R - 1.4, Math.PI * 1.15, Math.PI * 1.5);
    ctx.stroke();
    ctx.fillStyle = own.cloth;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.8;
    rr(ctx, cx - R - 1, cy - 3.2, 2 * R + 2, 2.4, 1);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#4a4e52";
    if (view !== "back") for (const x of view === "side" ? [-3, 2] : [-5, 0, 5]) ctx.fillRect(cx + x - 0.5, cy - 2.6, 1.1, 1.1);
    ctx.strokeStyle = shade(IRON, 0.7);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx + (view === "side" ? -1 : 0), cy - R - 1.8);
    ctx.lineTo(cx + (view === "side" ? -1 : 0), cy - 3.4);
    ctx.stroke();
  } else if (d.head === "knit") {
    const tail = view === "side" || d.cuff ? -1 : 1;
    ctx.fillStyle = g.c;
    ctx.beginPath();
    ctx.moveTo(cx - R - 0.8, cy - 2);
    ctx.quadraticCurveTo(cx - R, cy - R - 4.6, cx + tail * 2, cy - R - 3.4);
    ctx.quadraticCurveTo(cx + tail * (R + 4), cy - R - 2, cx + tail * (R + 4.5), cy - R + 3.4);
    ctx.quadraticCurveTo(cx + tail * (R + 1.6), cy - R, cx + R + 0.8, cy - 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ell(ctx, cx + tail * (R + 4.4), cy - R + 3.8, 1.9, 1.9, g.l);
    ctx.fillStyle = own.cloth;
    rr(ctx, cx - R - 1, cy - 3.6, 2 * R + 2, 3, 1.2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = own.dark;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let x = -R + 1; x < R; x += 2.2) {
      ctx.moveTo(cx + x, cy - 3.3);
      ctx.lineTo(cx + x, cy - 0.9);
    }
    ctx.stroke();
  } else if (d.head === "band") {
    ctx.fillStyle = own.cloth;
    rr(ctx, cx - R - 0.4, cy - 3.8, 2 * R + 0.8, 2.2, 1);
    ctx.fill();
    ctx.stroke();
    if (view !== "front") {
      const kx = view === "side" ? cx - R + 0.4 : cx;
      ctx.beginPath();
      ctx.moveTo(kx, cy - 2.6);
      ctx.lineTo(kx - 3, cy + 2.6);
      ctx.lineTo(kx - 1, cy + 2.8);
      ctx.closePath();
      ctx.fill();
    }
  }
}

function head(ctx: Ctx, f: Figure, cx: number, cy: number, view: View) {
  const d = f.look;
  if (view === "side") faceSide(ctx, d, cx, cy);
  else if (view === "front") faceFront(ctx, d, cx, cy);
  else {
    ctx.beginPath();
    ctx.arc(cx, cy, d.R, 0, Math.PI * 2);
    ctx.fillStyle = d.skin;
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  hairTop(ctx, d, cx, cy, view);
  if (view === "front") beardFront(ctx, d, cx, cy);
  else if (view === "side") beardSide(ctx, d, cx, cy);
  else if (d.spread > 2.2 && !d.cuff) {
    ell(ctx, cx - d.R - 0.4, cy + d.R - 0.5, 2.4, 3, d.beard.c);
    ell(ctx, cx + d.R + 0.4, cy + d.R - 0.5, 2.4, 3, d.beard.c);
  }
  headgear(ctx, f, cx, cy, view);
}

function bodyPath(ctx: Ctx, cx: number, top: number, bot: number, W: number) {
  ctx.beginPath();
  ctx.moveTo(cx - W / 2 - 1.6, top + 3.4);
  ctx.quadraticCurveTo(cx - W / 2 - 1.6, top, cx - W / 2 + 3, top);
  ctx.lineTo(cx + W / 2 - 3, top);
  ctx.quadraticCurveTo(cx + W / 2 + 1.6, top, cx + W / 2 + 1.6, top + 3.4);
  ctx.lineTo(cx + W / 2 - 2.2, bot);
  ctx.lineTo(cx - W / 2 + 2.2, bot);
  ctx.closePath();
}

function torso(ctx: Ctx, f: Figure, view: View, y0: number, b: number) {
  const d = f.look;
  const W = view === "side" ? d.w * SIDE_DEPTH : d.w;
  const cx = view === "side" ? 0.8 : 0;
  const top = y0 - d.th + b;
  const bot = y0 + 2.5;
  ctx.fillStyle = d.jerkin.c;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.9;
  bodyPath(ctx, cx, top, bot, W);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,.12)";
  if (view === "side") ctx.fillRect(cx - W / 2 + 1.2, top + 4, 3.4, bot - top - 6);
  else ctx.fillRect(cx + W / 2 - 5, top + 4, 3.6, bot - top - 6);
  if (view !== "front") return;
  ctx.fillStyle = d.shirt.c;
  ctx.beginPath();
  ctx.moveTo(cx - 3.4, top + 0.4);
  ctx.lineTo(cx + 3.4, top + 0.4);
  ctx.lineTo(cx, top + 9);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = d.jerkin.s;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - W / 2 + 3, top + 1);
  ctx.lineTo(cx - W / 2 + 4.2, y0 - 7);
  ctx.moveTo(cx + W / 2 - 3, top + 1);
  ctx.lineTo(cx + W / 2 - 4.2, y0 - 7);
  ctx.stroke();
}

function belt(ctx: Ctx, f: Figure, view: View, y0: number) {
  const d = f.look;
  const W = (view === "side" ? d.w * SIDE_DEPTH : d.w) * 0.86;
  const cx = view === "side" ? 0.8 : 0;
  const own = ownOf(f.color);
  const top = y0 - 7.4;
  const h = 5.4;
  ctx.fillStyle = own.cloth;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  rr(ctx, cx - W / 2 - 0.4, top, W + 0.8, h, 1.8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = own.dark;
  ctx.fillRect(cx - W / 2 + 0.6, top + h - 1.5, W - 1.2, 1.2);
  ctx.fillStyle = own.light;
  ctx.fillRect(cx - W / 2 + 0.6, top + 0.5, W - 1.2, 0.9);
  if (view === "back") return;
  const bx = view === "side" ? cx + W / 2 - 2.4 : cx;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.7;
  ctx.fillStyle = "#9aa0a6";
  rr(ctx, bx - 2.2, top + 0.4, 4.4, h - 0.8, 0.8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = own.dark;
  ctx.fillRect(bx - 1, top + 1.4, 2, h - 2.8);
}

function knotTails(ctx: Ctx, f: Figure, y0: number) {
  const W = f.look.w * SIDE_DEPTH;
  const flutter = Math.sin(f.clock * 6) * 0.8 + (f.pose.moving ? 2.2 * f.pose.stride : 0);
  const x = 0.8 - W / 2 + 1;
  const own = ownOf(f.color);
  ctx.fillStyle = own.cloth;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  // Kept short: a longer tail reads as a third arm from the side.
  ctx.beginPath();
  ctx.moveTo(x + 0.4, y0 - 5);
  ctx.lineTo(x - 1.6 - flutter * 0.8, y0 + 2.6);
  ctx.lineTo(x + 0.6 - flutter * 0.6, y0 + 3);
  ctx.lineTo(x + 1.8, y0 - 4);
  ctx.closePath();
  ctx.moveTo(x + 0.4, y0 - 5);
  ctx.lineTo(x - 3.2 - flutter, y0 + 0.8);
  ctx.lineTo(x - 1.4 - flutter, y0 + 1.6);
  ctx.lineTo(x + 1.2, y0 - 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ell(ctx, x + 0.6, y0 - 4.6, 1.6, 1.6, own.dark);
}

function boot(ctx: Ctx, d: Look, x: number, y: number, near: boolean, side: boolean) {
  ctx.fillStyle = near ? d.boot : BOOT_SHADE;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  if (side) rr(ctx, x - 4, y - 3.3, 10.6, 5, [2.4, 3.2, 1.6, 1.6]);
  else rr(ctx, x - 4.6, y - 3.4, 9.2, 5.2, 2.4);
  ctx.fill();
  ctx.stroke();
}

function armDraw(ctx: Ctx, d: Look, sh: readonly [number, number], el: readonly [number, number], ha: readonly [number, number], near: boolean) {
  const w = d.armW;
  const sleeve = near ? d.shirt.c : d.shirt.s;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(sh[0], sh[1]);
  ctx.lineTo(el[0], el[1]);
  ctx.lineTo(ha[0], ha[1]);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = w + 1.8;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(el[0], el[1]);
  ctx.lineTo(ha[0], ha[1]);
  ctx.strokeStyle = near ? d.skin : d.skinShade;
  ctx.lineWidth = w - 0.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(sh[0], sh[1]);
  ctx.lineTo(el[0], el[1]);
  ctx.strokeStyle = sleeve;
  ctx.lineWidth = w;
  ctx.stroke();
  ell(ctx, el[0], el[1], w * 0.5, w * 0.5, sleeve);
  ctx.lineCap = "butt";
  ctx.beginPath();
  ctx.moveTo(el[0] + (ha[0] - el[0]) * 0.45, el[1] + (ha[1] - el[1]) * 0.45);
  ctx.lineTo(el[0] + (ha[0] - el[0]) * 0.9, el[1] + (ha[1] - el[1]) * 0.9);
  ctx.strokeStyle = d.bracer;
  ctx.lineWidth = w + 0.8;
  ctx.stroke();
  ctx.lineCap = "round";
  ell(ctx, ha[0], ha[1], 3, 3, near ? d.skin : d.skinShade);
}

interface Hand {
  h: [number, number];
  phi: number;
}

function figSide(ctx: Ctx, f: Figure, scale: number): Hand {
  const { look: d, pose: o } = f;
  const hipY = -(d.leg + 1.4) - o.bob;
  const dy = LOAD_TORSO - d.th;
  const c = Math.cos(o.lean);
  const s = Math.sin(o.lean);
  const toTorso = (px: number, py: number): [number, number] => [px * c - py * s, hipY + px * s + py * c];
  const thigh = d.leg * 0.52;
  const shin = d.leg * 0.48;

  const leg = (phase: number, near: boolean) => {
    let theta: number;
    let knee: number;
    if (o.moving) {
      theta = Math.sin(phase) * 0.6 * o.stride;
      knee = Math.max(0, Math.cos(phase)) * 0.8 * o.stride;
    } else {
      theta = near ? o.stance : -o.stance;
      knee = 0;
    }
    const k: [number, number] = [Math.sin(theta) * thigh, hipY + Math.cos(theta) * thigh];
    const foot: [number, number] = [k[0] + Math.sin(theta - knee) * shin, k[1] + Math.cos(theta - knee) * shin];
    limb(ctx, [0, hipY], k, foot, d.legW, near ? d.pants.c : d.pants.s);
    boot(ctx, d, foot[0], foot[1] + 1.4, near, true);
  };

  const arm = (angle: number, bend: number, near: boolean, tool: Pose["tool"], target: Pose["reachNear"]): Hand => {
    const shoulder = toTorso(0.5, -d.th + 3.5 + o.breathe);
    let elbow: [number, number];
    let hand: [number, number];
    if (target) {
      // The cart handle sits at a fixed height in world pixels, so it is undone from the figure's scale.
      const goal: Pt = o.cart && o.moving ? [7 / scale, -LOAD_TORSO / scale + d.leg + 1.4] : [target[0], target[1] + dy];
      const t = toTorso(goal[0], goal[1]);
      [elbow, hand] = reach(shoulder[0], shoulder[1], t[0], t[1], UPPER, LOWER);
    } else {
      const a1 = angle + o.lean * 0.5;
      elbow = [shoulder[0] + Math.sin(a1) * UPPER, shoulder[1] + Math.cos(a1) * UPPER];
      const a2 = a1 + bend;
      hand = [elbow[0] + Math.sin(a2) * LOWER, elbow[1] + Math.cos(a2) * LOWER];
    }
    const phi = Math.atan2(hand[0] - elbow[0], hand[1] - elbow[1]);
    armDraw(ctx, d, shoulder, elbow, hand, near);
    if (tool === "ledger") {
      ctx.save();
      ctx.translate(hand[0] + 1, hand[1]);
      ctx.rotate(-0.12);
      toolShape(ctx, "ledger");
      ctx.restore();
    } else if (tool) {
      ctx.save();
      ctx.translate(hand[0], hand[1]);
      ctx.rotate(Math.PI - (o.toolAngle ?? phi));
      toolShape(ctx, tool);
      ctx.restore();
    }
    return { h: hand, phi };
  };

  arm(o.armFar, o.bendFar, false, undefined, o.reachFar);
  leg(o.gait + Math.PI, false);
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(o.lean);
  if (o.load) {
    ctx.save();
    ctx.translate(0, dy);
    loadBehind(ctx, o.load);
    ctx.restore();
  }
  const b = o.breathe;
  torso(ctx, f, "side", 0, b);
  belt(ctx, f, "side", 0);
  if (o.load) {
    ctx.save();
    ctx.translate(0, dy);
    loadSide(ctx, o.load);
    ctx.restore();
  }
  head(ctx, f, 1.8, -d.th - d.R * 0.42 + b, "side");
  knotTails(ctx, f, 0);
  ctx.restore();
  leg(o.gait, true);
  return arm(o.armNear, o.bendNear, true, o.tool, o.reachNear);
}

function hands(ctx: Ctx, f: Figure, hipY: number): [number, number] | undefined {
  const { look: d, pose: o, clock } = f;
  const b = o.breathe;
  const sx = d.w / 2;
  let grip: [number, number] | undefined;
  for (const s of [-1, 1]) {
    const shoulder: [number, number] = [s * (sx - 0.6), hipY - d.th + 3.5 + b];
    let elbow: [number, number];
    let hand: [number, number];
    if (o.wave && s === 1) {
      const w = Math.sin(clock * 8) * 2.6;
      elbow = [s * (sx + 3), hipY - d.th - 1];
      hand = [s * (sx + 3.4) + w, hipY - d.th - 8.5];
    } else if (o.load) {
      elbow = [s * (sx + 2.6), hipY - d.th * 0.5];
      hand = [s * (sx - 1.8), hipY - d.th + 1];
    } else if (o.cart && o.moving) {
      elbow = [s * (sx + 1), hipY - 7];
      hand = [s * (sx - 1.5), hipY - 3];
    } else {
      const sw = o.moving ? Math.sin(o.gait + (s < 0 ? Math.PI : 0)) * 2 * o.stride : 0;
      elbow = [s * (sx + 1.8), hipY - d.th * 0.5 + sw * 0.4];
      hand = [s * (sx + 2), hipY - 0.5 + sw];
    }
    armDraw(ctx, d, shoulder, elbow, hand, s < 0);
    if (s === 1) grip = hand;
  }
  return grip;
}

function figFront(ctx: Ctx, f: Figure, back: boolean) {
  const { look: d, pose: o } = f;
  const hipY = -(d.leg + 1.4) - o.bob;
  const b = o.breathe;
  const dy = LOAD_TORSO - d.th;
  const view: View = back ? "back" : "front";
  if (o.load && !back) {
    ctx.save();
    ctx.translate(0, hipY + dy);
    loadAcross(ctx, o.load, false);
    ctx.restore();
  }
  const thigh = d.leg * 0.52;
  for (const s of [-1, 1]) {
    const phase = o.gait + (s < 0 ? 0 : Math.PI);
    const lift = o.moving ? Math.max(0, Math.sin(phase)) * 2.6 * o.stride : 0;
    const x = s * 4.6;
    limb(ctx, [x, hipY], [x + s * 0.3, hipY + thigh], [x + s * 0.5, -3.2 - lift], d.legW, s < 0 ? d.pants.c : d.pants.s);
    boot(ctx, d, x + s * 0.5, -1.2 - lift, true, false);
  }
  torso(ctx, f, view, hipY, b);
  belt(ctx, f, view, hipY);
  if (back && o.load) {
    ctx.save();
    ctx.translate(0, hipY + dy);
    loadAcross(ctx, o.load, true);
    ctx.restore();
  }
  const grip = hands(ctx, f, hipY);
  if (o.tool && !back && grip) {
    ctx.save();
    ctx.translate(grip[0], grip[1]);
    ctx.rotate(o.tool === "ledger" ? -0.1 : 0.2);
    toolShape(ctx, o.tool);
    ctx.restore();
  }
  head(ctx, f, 0, hipY - d.th - d.R * 0.42 + b, view);
}

function figSit(ctx: Ctx, f: Figure) {
  const d = f.look;
  const hipY = -5.5;
  for (const s of [-1, 1]) {
    limb(ctx, [s * 4, hipY], [s * 5, -2.6], [s * 5.4, -1.4], d.legW, s < 0 ? d.pants.c : d.pants.s);
    boot(ctx, d, s * 5.4, 0.6, true, false);
  }
  torso(ctx, f, "front", hipY, 0);
  belt(ctx, f, "front", hipY);
  for (const s of [-1, 1]) {
    armDraw(ctx, d, [s * (d.w / 2 - 0.6), hipY - d.th + 3.5], [s * (d.w / 2 + 1.6), hipY - d.th * 0.45], [s * (d.w / 2 - 3), hipY - 3], s < 0);
  }
  head(ctx, f, 0.6, hipY - d.th - d.R * 0.42 + 1.2, "front");
}

function drawLine(ctx: Ctx, at: Pt, facing: number, scale: number, hand: Hand, f: Figure) {
  const cast = f.pose.cast;
  if (cast === undefined || cast < 0.17 || !f.target) return;
  const tipLocal: Pt = [hand.h[0] + Math.sin(hand.phi) * 34, hand.h[1] + Math.cos(hand.phi) * 34];
  const tip: Pt = [at[0] + facing * tipLocal[0] * scale, at[1] + tipLocal[1] * scale];
  const bobY = f.target[1] + Math.sin(f.clock * 3) * 1.1;
  let bx = f.target[0];
  let by = bobY;
  if (cast < 0.27) {
    const k = (cast - 0.17) / 0.1;
    bx = tip[0] + (f.target[0] - tip[0]) * k;
    by = tip[1] + (bobY - tip[1]) * k - Math.sin(k * Math.PI) * 24;
  }
  ctx.strokeStyle = "rgba(240,240,240,.75)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(tip[0], tip[1]);
  ctx.quadraticCurveTo((tip[0] + bx) / 2, (tip[1] + by) / 2 + 10, bx, by);
  ctx.stroke();
  ell(ctx, bx, by, 2.2, 1.5, "#e2574c");
  if (cast < 0.27) return;
  const ring = (f.clock * 0.8) % 1;
  ctx.strokeStyle = `rgba(255,255,255,${0.6 * (1 - ring)})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(bx, by + 1, 3 + ring * 9, 1.2 + ring * 3.5, 0, 0, Math.PI * 2);
  ctx.stroke();
}

function drawSleep(ctx: Ctx, at: Pt, clock: number, top: number) {
  ctx.fillStyle = "#fff";
  ctx.font = "700 11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  for (let i = 0; i < 2; i++) {
    const rise = (clock * 0.6 + i * 0.5) % 1;
    ctx.globalAlpha = 1 - rise;
    ctx.fillText("z", at[0] + 10 + rise * 6, at[1] - top - rise * 14);
  }
  ctx.globalAlpha = 1;
}

export function drawFigure(ctx: Ctx, at: Pt, f: Figure) {
  const { pose, dir, look: d } = f;
  const facing = dir === "left" ? -1 : 1;
  const scale = BASE * d.height;
  ell(ctx, at[0] + 1, at[1], (d.w * 0.5 + 1.5) * scale, 3.8 * scale, "rgba(20,12,6,.34)");

  const cartAhead = pose.cart && (dir === "left" || dir === "right");
  if (pose.cart && dir === "back") drawHandCart(ctx, at[0] + 6, at[1] - 9, 1, pose.cartLoaded);
  else if (cartAhead) drawHandCart(ctx, at[0] + facing * 25, at[1], facing, pose.cartLoaded);

  ctx.save();
  ctx.translate(at[0], at[1]);
  ctx.scale(scale, scale);
  let hand: Hand | undefined;
  if (pose.sit) figSit(ctx, f);
  else if (dir === "left" || dir === "right") {
    ctx.scale(facing, 1);
    hand = figSide(ctx, f, scale);
  } else figFront(ctx, f, dir === "back");
  ctx.restore();

  if (pose.cart && dir === "front") drawHandCart(ctx, at[0] - 2, at[1] + 13, 1, pose.cartLoaded);
  if (hand && pose.tool === "rod") drawLine(ctx, at, facing, scale, hand, f);
  if (pose.sit) drawSleep(ctx, at, f.clock, (d.th + 14) * scale);
}

const LOAD_COLOR: Record<string, string> = { read: "#8c5b34", run: "#a8a398", web: "#7fb6d6", edit: "#d6b074", git: "#cdb27a", hunt: "#a5845f" };

export function drawFarFigure(ctx: Ctx, at: Pt, d: Look, color: string, pose: Pose, pit = false, glows?: number[]) {
  const own = ownOf(color);
  const [x, y] = at;
  const k = 1.1;
  const W = d.w * 0.95;
  ell(ctx, x + 1, y, W / 2 + 1.5, 3.2, "rgba(20,12,6,.35)");
  const legTop = y - d.leg * k - 1;
  ctx.fillStyle = d.pants.c;
  ctx.beginPath();
  ctx.roundRect(x - W * 0.34, legTop, W * 0.3, y - legTop, 1.5);
  ctx.roundRect(x + W * 0.04, legTop, W * 0.3, y - legTop, 1.5);
  ctx.fill();
  const top = legTop - d.th * k;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1;
  ctx.fillStyle = d.jerkin.c;
  bodyPath(ctx, x, top, legTop + 3, W);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = d.skin;
  rr(ctx, x - W / 2 - 3.2, legTop - 9, 3.4, 7, 1.6);
  ctx.fill();
  rr(ctx, x + W / 2 - 0.2, legTop - 9, 3.4, 7, 1.6);
  ctx.fill();
  const R = d.R;
  const hy = top - R * 0.4;
  ell(ctx, x, hy, R, R, d.skin);
  ctx.fillStyle = d.beard.c;
  ctx.beginPath();
  const L = d.style === "chops" ? 1 : d.cuff ? d.len * 0.85 : d.len;
  const half = d.style === "braid" ? 3 : R - 0.4 + d.spread;
  ctx.moveTo(x - R + 0.2, hy + 0.5);
  ctx.quadraticCurveTo(x - half - 0.5, hy + R + L * 0.4, x, hy + R + L);
  ctx.quadraticCurveTo(x + half + 0.5, hy + R + L * 0.4, x + R - 0.2, hy + 0.5);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = own.cloth;
  rr(ctx, x - W / 2, legTop - 7, W, 5.6, 1.6);
  ctx.fill();
  if (pit && d.pit) {
    ctx.fillStyle = d.pitTone.c;
    ctx.beginPath();
    ctx.arc(x, hy - 1.6, R + 1, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = own.cloth;
    ctx.fillRect(x - R - 1, hy - 4, 2 * R + 2, 2.4);
    ell(ctx, x, hy - R + 0.2, 2.2, 2.2, "#ffe07a");
    if (glows) pushGlow(ctx, x, hy - R, glows);
  } else if (d.head === "helm") {
    ctx.fillStyle = IRON;
    ctx.beginPath();
    ctx.arc(x, hy - 1.2, R + 0.8, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = own.cloth;
    ctx.fillRect(x - R - 1, hy - 3.4, 2 * R + 2, 2.4);
  } else if (d.head === "knit") {
    ctx.fillStyle = d.headTone.c;
    ctx.beginPath();
    ctx.arc(x, hy - 1.6, R + 1, Math.PI, 0);
    ctx.lineTo(x + R + 4, hy - R + 3);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = own.cloth;
    ctx.fillRect(x - R - 1, hy - 3.6, 2 * R + 2, 2.8);
  } else if (d.head === "band") {
    ctx.fillStyle = d.hair.c;
    ctx.beginPath();
    ctx.arc(x, hy - 1.4, R + 0.4, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = own.cloth;
    ctx.fillRect(x - R, hy - 3.8, 2 * R, 2.4);
  } else if (d.head === "hair") {
    ctx.fillStyle = d.hair.c;
    ctx.beginPath();
    ctx.arc(x, hy - 1.4, R + 0.4, Math.PI, 0);
    ctx.fill();
  }
  const carried = pose.cart ? "git" : pose.load;
  if (carried) {
    ctx.fillStyle = LOAD_COLOR[carried]!;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 1;
    rr(ctx, x - W / 2 - 11, top + 2, 11, 8, 3);
    ctx.fill();
    ctx.stroke();
  }
}
