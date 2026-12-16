import { shade, TRIBELESS, tribeCloth } from "./colors";
import { drawHandCart, ell, limb, loadAcross, loadBehind, loadSide, OUTLINE, reach, rr, toolShape } from "./gear";
import type { Pt } from "./iso";
import type { Look } from "./look";
import type { Dir, Pose } from "./pose";

type Ctx = CanvasRenderingContext2D;

const BOOT_SHADE = "#1a130d";
const UPPER = 7;
const LOWER = 6.6;

const ownership = new Map<string, { dark: string; light: string; cloth: string; clothShade: string }>();
function tones(color: string) {
  let found = ownership.get(color);
  if (!found) {
    const cloth = tribeCloth(color);
    found = { dark: shade(color, 0.68), light: shade(color, 1.22), cloth, clothShade: shade(cloth, 0.8) };
    ownership.set(color, found);
  }
  return found;
}

function dressed(look: Look, color: string): Look {
  if (color === TRIBELESS) return look;
  const { cloth, clothShade } = tones(color);
  return { ...look, shirt: cloth, shirtShade: clothShade };
}

export interface Figure {
  look: Look;
  /** The workshop's colour, or `TRIBELESS`, which leaves the figure in its own shirt. */
  color: string;
  pose: Pose;
  dir: Dir;
  /** Seconds, already offset by the apprentice's phase, for the flutter and the wave. */
  clock: number;
  /** The figure cannot know where the water is, so the scene says where the bobber lands. */
  target?: Pt;
}

type View = "front" | "side" | "back";

function head(ctx: Ctx, look: Look, own: string, cx: number, cy: number, view: View) {
  const R = 7.2;
  const hs = look.hairStyle;
  const hair = look.hair;
  ctx.fillStyle = look.skinShade;
  ctx.fillRect(cx - 2.7, cy + R - 3.4, 5.4, 5);
  ctx.fillStyle = hair;
  if (hs === 1) {
    ctx.beginPath();
    if (view === "side") ctx.roundRect(cx - R - 1, cy - 3, R * 1.05, R * 2.2, [4, 2, 4, 4]);
    else ctx.roundRect(cx - R - 1, cy - 3, R * 2 + 2, R * (view === "back" ? 2.1 : 1.9), [R, R, 3, 3]);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = look.skin;
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,.1)";
  ctx.beginPath();
  ctx.arc(cx + 2, cy + 1, R - 1, -0.4, 1.9);
  ctx.fill();
  if (view === "side") ell(ctx, cx - 1, cy + 1.2, 1.7, 2.3, look.skinShade);
  ctx.fillStyle = hair;
  if (hs !== 3) {
    ctx.beginPath();
    if (view === "back") ctx.arc(cx, cy - 0.3, R + 0.3, 0, Math.PI * 2);
    else if (view === "side") {
      ctx.arc(cx - 0.8, cy - 0.9, R + 0.3, Math.PI * 0.78, Math.PI * 2.04);
      ctx.lineTo(cx - 1.5, cy);
    } else ctx.arc(cx, cy - 1.1, R + 0.4, Math.PI, Math.PI * 2);
    ctx.fill();
  } else if (view === "back") {
    ctx.beginPath();
    ctx.ellipse(cx, cy + 2.6, R - 0.6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (view === "side") {
    ctx.beginPath();
    ctx.ellipse(cx - 5.2, cy + 0.8, 2, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(cx - 6, cy + 0.6, 1.7, 3.4, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 6, cy + 0.6, 1.7, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (hs === 2) {
    ctx.beginPath();
    ctx.arc(view === "side" ? cx - 4.6 : cx, cy - (view === "side" ? R - 0.4 : R + 1), 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.7;
    ctx.stroke();
  }
  if (look.beard && view !== "back") {
    ctx.fillStyle = hair;
    ctx.beginPath();
    if (view === "side") ctx.ellipse(cx + 2.2, cy + 4.4, 4.6, 3.4, 0, 0, Math.PI * 2);
    else ctx.roundRect(cx - 5.6, cy + 1.8, 11.2, 6.2, [2, 2, 6, 6]);
    ctx.fill();
  }
  if (view === "front") {
    ctx.fillStyle = "#2a1a10";
    ctx.fillRect(cx - 3.7, cy - 0.3, 1.9, 2.5);
    ctx.fillRect(cx + 1.8, cy - 0.3, 1.9, 2.5);
    ctx.fillStyle = hair;
    ctx.fillRect(cx - 4.2, cy - 2.7, 3, 1);
    ctx.fillRect(cx + 1.2, cy - 2.7, 3, 1);
    ctx.fillStyle = "rgba(215,110,90,.3)";
    ctx.fillRect(cx - 5.6, cy + 2.2, 2.4, 1.8);
    ctx.fillRect(cx + 3.2, cy + 2.2, 2.4, 1.8);
    ell(ctx, cx, cy + 2.6, 1.1, 0.9, "rgba(140,70,45,.4)");
    if (!look.beard) {
      ctx.fillStyle = "rgba(120,45,30,.7)";
      ctx.fillRect(cx - 1.2, cy + 4.6, 2.4, 0.9);
    }
  } else if (view === "side") {
    ctx.fillStyle = "#2a1a10";
    ctx.fillRect(cx + 2.7, cy - 0.3, 1.9, 2.5);
    ctx.fillStyle = hair;
    ctx.fillRect(cx + 2.1, cy - 2.7, 3.2, 1);
    ctx.fillStyle = "rgba(215,110,90,.3)";
    ctx.fillRect(cx + 0.8, cy + 2.4, 2.6, 1.8);
    ctx.fillStyle = look.skin;
    ctx.beginPath();
    ctx.moveTo(cx + R - 0.6, cy - 0.4);
    ctx.lineTo(cx + R + 1.9, cy + 1.8);
    ctx.lineTo(cx + R - 0.6, cy + 3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.6;
    ctx.stroke();
  }
  if (look.hat) hat(ctx, look, own, cx + (view === "side" ? 0.6 : 0), cy, view);
}

function hat(ctx: Ctx, look: Look, own: string, hx: number, cy: number, view: View) {
  const R = 7.2;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  if (look.hatKind === 0) {
    ctx.fillStyle = look.hatShade;
    ctx.beginPath();
    ctx.ellipse(hx, cy - 3.9, 10.6, 2.9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = look.hatColor;
    rr(ctx, hx - 5.8, cy - 10.8, 11.6, 7.4, [5.5, 5.5, 1, 1]);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = own;
    ctx.fillRect(hx - 5.8, cy - 6.5, 11.6, 2.3);
  } else if (look.hatKind === 1) {
    ctx.fillStyle = look.hatColor;
    ctx.beginPath();
    ctx.arc(hx, cy - 2.4, R + 0.6, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = own;
    ctx.fillRect(hx - R - 0.6, cy - 4.5, (R + 0.6) * 2, 1.9);
    if (view !== "back") {
      ctx.fillStyle = look.hatShade;
      if (view === "side") rr(ctx, hx + 3, cy - 3.6, 8, 2.2, 1);
      else rr(ctx, hx - 6.5, cy - 3.5, 13, 2.2, 1);
      ctx.fill();
    }
  } else {
    ctx.fillStyle = look.hatColor;
    ctx.beginPath();
    ctx.arc(hx, cy - 1.8, R + 0.8, Math.PI, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = look.hatLight;
    rr(ctx, hx - R - 0.9, cy - 4.4, (R + 0.9) * 2, 3.8, 1.9);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = own;
    ctx.fillRect(hx - 4, cy - 3.4, 8, 1.1);
    ell(ctx, hx, cy - R - 2.4, 2.4, 2.4, look.hatLight);
  }
}

interface Hand {
  h: [number, number];
  phi: number;
}

function figSide(ctx: Ctx, f: Figure): Hand {
  const { look, pose: o, color: own, clock } = f;
  const tone = tones(own);
  const hipY = -16 - o.bob;
  const c = Math.cos(o.lean);
  const s = Math.sin(o.lean);
  const toTorso = (px: number, py: number): [number, number] => [px * c - py * s, hipY + px * s + py * c];

  const leg = (phase: number, near: boolean) => {
    let theta: number;
    let knee: number;
    if (o.moving) {
      theta = Math.sin(phase) * 0.5 * o.stride;
      knee = Math.max(0, Math.cos(phase)) * 0.7 * o.stride;
    } else {
      theta = near ? o.stance : -o.stance;
      knee = 0;
    }
    const k: [number, number] = [Math.sin(theta) * 7.4, hipY + Math.cos(theta) * 7.4];
    const foot: [number, number] = [k[0] + Math.sin(theta - knee) * 7.2, k[1] + Math.cos(theta - knee) * 7.2];
    limb(ctx, [0, hipY], k, foot, 6, near ? look.pants : look.pantsShade);
    ctx.fillStyle = near ? look.boot : BOOT_SHADE;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.8;
    rr(ctx, foot[0] - 3.6, foot[1] - 3.1, 9.4, 4.5, [2.2, 2.8, 1.6, 1.6]);
    ctx.fill();
    ctx.stroke();
  };

  const arm = (angle: number, bend: number, near: boolean, tool: Pose["tool"], target: Pose["reachNear"]): Hand => {
    const shoulder = toTorso(0.5, -16 + o.breathe);
    let elbow: [number, number];
    let hand: [number, number];
    if (target) {
      const t = toTorso(target[0], target[1]);
      [elbow, hand] = reach(shoulder[0], shoulder[1], t[0], t[1], UPPER, LOWER);
    } else {
      const a1 = angle + o.lean * 0.5;
      elbow = [shoulder[0] + Math.sin(a1) * UPPER, shoulder[1] + Math.cos(a1) * UPPER];
      const a2 = a1 + bend;
      hand = [elbow[0] + Math.sin(a2) * LOWER, elbow[1] + Math.cos(a2) * LOWER];
    }
    const phi = Math.atan2(hand[0] - elbow[0], hand[1] - elbow[1]);
    limb(ctx, shoulder, elbow, hand, 4.8, near ? look.shirt : look.shirtShade);
    ell(ctx, hand[0], hand[1], 2.6, 2.6, near ? look.skin : look.skinShade);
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
  if (o.load) loadBehind(ctx, o.load);
  const b = o.breathe;
  ctx.fillStyle = look.shirt;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.9;
  rr(ctx, -6.8, -19 + b, 13.6, 21, 5.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,.13)";
  rr(ctx, -6.8, -19 + b, 4.6, 21, [5.5, 0, 0, 5.5]);
  ctx.fill();
  ctx.fillStyle = own;
  rr(ctx, -6.8, -7, 13.6, 6, 1.8);
  ctx.fill();
  ctx.fillStyle = tone.dark;
  ctx.fillRect(-6.8, -2.4, 13.6, 1.4);
  ctx.fillStyle = tone.light;
  ctx.fillRect(-6.8, -7, 13.6, 1);
  ell(ctx, 5, -4.2, 2.4, 2.4, tone.dark);
  ctx.fillStyle = tone.dark;
  rr(ctx, 4, -3, 2.4, 6.5, 1);
  ctx.fill();
  ell(ctx, 0, -4, 1.5, 1.5, "#d9b45a");
  if (o.load) loadSide(ctx, o.load);
  head(ctx, look, own, 1.2, -27 + b, "side");
  const flutter = Math.sin(clock * 6) * 0.8 + (o.moving ? 2.4 * o.stride : 0);
  ctx.fillStyle = own;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-4.6, -18.4 + b);
  ctx.quadraticCurveTo(-10, -17 - flutter, -13.5, -12 + flutter * 1.5);
  ctx.lineTo(-10.6, -9.8 + flutter);
  ctx.quadraticCurveTo(-7.5, -13.5, -3, -15.5 + b);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  rr(ctx, -5.8, -21.4 + b, 12.8, 5.6, 2.8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = tone.light;
  ctx.fillRect(-4, -20.4 + b, 9, 1);
  ctx.restore();
  leg(o.gait, true);
  return arm(o.armNear, o.bendNear, true, o.tool, o.reachNear);
}

function hands(ctx: Ctx, f: Figure): [number, number] | undefined {
  const { look, pose: o, clock } = f;
  const hipY = -16 - o.bob;
  const b = o.breathe;
  let grip: [number, number] | undefined;
  for (const s of [-1, 1]) {
    const shoulder: [number, number] = [s * 7.6, hipY - 15.5 + b];
    let elbow: [number, number];
    let hand: [number, number];
    if (o.wave && s === 1) {
      const w = Math.sin(clock * 8) * 2.6;
      elbow = [s * 10.4, hipY - 20];
      hand = [s * 10.8 + w, hipY - 28.5];
    } else if (o.load) {
      elbow = [s * 10.6, hipY - 10.5];
      hand = [s * 6.6, hipY - 19.5];
    } else if (o.cart && o.moving) {
      elbow = [s * 8.4, hipY - 8];
      hand = [s * 6.2, hipY - 3.5];
    } else {
      const sw = o.moving ? Math.sin(o.gait + (s < 0 ? Math.PI : 0)) * 2 * o.stride : 0;
      elbow = [s * 9.2, hipY - 8 + sw * 0.4];
      hand = [s * 9.4, hipY - 1 + sw];
    }
    limb(ctx, shoulder, elbow, hand, 4.8, s > 0 ? look.shirtShade : look.shirt);
    ell(ctx, hand[0], hand[1], 2.6, 2.6, look.skin);
    if (s === 1) grip = hand;
  }
  return grip;
}

function figFront(ctx: Ctx, f: Figure, back: boolean) {
  const { look, pose: o, color: own } = f;
  const tone = tones(own);
  const hipY = -16 - o.bob;
  const b = o.breathe;
  if (o.load && !back) {
    ctx.save();
    ctx.translate(0, hipY);
    loadAcross(ctx, o.load, false);
    ctx.restore();
  }
  for (const s of [-1, 1]) {
    const phase = o.gait + (s < 0 ? 0 : Math.PI);
    const lift = o.moving ? Math.max(0, Math.sin(phase)) * 2.8 * o.stride : 0;
    const x = s * 3.6;
    limb(ctx, [x, hipY], [x + s * 0.3, hipY + 7], [x + s * 0.5, -3.4 - lift], 6, s < 0 ? look.pants : look.pantsShade);
    ctx.fillStyle = look.boot;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.8;
    rr(ctx, x + s * 0.5 - 4, -4.6 - lift, 8, 5, 2.2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = look.shirt;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.9;
  rr(ctx, -6.8, hipY - 19 + b, 13.6, 21, 5.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,.13)";
  rr(ctx, 2.2, hipY - 19 + b, 4.6, 21, [0, 5.5, 5.5, 0]);
  ctx.fill();
  if (!back && o.load === "run") {
    ctx.strokeStyle = "#5a3b20";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-5, hipY - 17);
    ctx.lineTo(4, hipY - 6);
    ctx.moveTo(5, hipY - 17);
    ctx.lineTo(-4, hipY - 6);
    ctx.stroke();
  }
  ctx.fillStyle = own;
  rr(ctx, -6.8, hipY - 7, 13.6, 6, 1.8);
  ctx.fill();
  ctx.fillStyle = tone.dark;
  ctx.fillRect(-6.8, hipY - 2.4, 13.6, 1.4);
  ctx.fillStyle = tone.light;
  ctx.fillRect(-6.8, hipY - 7, 13.6, 1);
  if (!back) {
    rr(ctx, -1.7, hipY - 6.2, 3.4, 4.4, 0.8);
    ctx.fillStyle = "#d9b45a";
    ctx.fill();
  } else {
    ctx.fillStyle = tone.dark;
    ctx.beginPath();
    ctx.moveTo(0, hipY - 1);
    ctx.lineTo(-3.4, hipY + 3.4);
    ctx.lineTo(-0.8, hipY + 3.4);
    ctx.closePath();
    ctx.moveTo(0, hipY - 1);
    ctx.lineTo(3.4, hipY + 3.4);
    ctx.lineTo(0.8, hipY + 3.4);
    ctx.closePath();
    ctx.fill();
  }
  if (back && o.load) {
    ctx.save();
    ctx.translate(0, hipY);
    loadAcross(ctx, o.load, true);
    ctx.restore();
  }
  const grip = hands(ctx, f);
  if (o.tool && !back && grip) {
    ctx.save();
    ctx.translate(grip[0], grip[1]);
    ctx.rotate(o.tool === "ledger" ? -0.1 : 0.2);
    toolShape(ctx, o.tool);
    ctx.restore();
  }
  head(ctx, look, own, 0, hipY - 27 + b, back ? "back" : "front");
  ctx.fillStyle = own;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  rr(ctx, -6.4, hipY - 21.4 + b, 12.8, 5.6, 2.8);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = tone.light;
  ctx.fillRect(-4.6, hipY - 20.4 + b, 9.2, 1);
  if (!back) {
    ctx.fillStyle = tone.dark;
    ctx.beginPath();
    ctx.moveTo(-3, hipY - 16.4 + b);
    ctx.lineTo(-5.8, hipY - 9 + b);
    ctx.lineTo(-1.8, hipY - 10.4 + b);
    ctx.lineTo(0.6, hipY - 16.4 + b);
    ctx.closePath();
    ctx.fill();
  }
}

function figSit(ctx: Ctx, f: Figure) {
  const { look, color: own } = f;
  const tone = tones(own);
  const hipY = -7;
  for (const s of [-1, 1]) {
    limb(ctx, [s * 3.6, hipY], [s * 4.6, -3.4], [s * 5, -1.6], 6, s < 0 ? look.pants : look.pantsShade);
    ctx.fillStyle = look.boot;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.8;
    rr(ctx, s * 5 - 4, -4.4, 8, 4.6, 2.2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.fillStyle = look.shirt;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.9;
  rr(ctx, -6.8, hipY - 19, 13.6, 20, 5.5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(0,0,0,.13)";
  rr(ctx, 2.2, hipY - 19, 4.6, 20, [0, 5.5, 5.5, 0]);
  ctx.fill();
  ctx.fillStyle = own;
  rr(ctx, -6.8, hipY - 7, 13.6, 6, 1.8);
  ctx.fill();
  ctx.fillStyle = tone.dark;
  ctx.fillRect(-6.8, hipY - 2.4, 13.6, 1.4);
  rr(ctx, -1.7, hipY - 6.2, 3.4, 4.4, 0.8);
  ctx.fillStyle = "#d9b45a";
  ctx.fill();
  for (const s of [-1, 1]) {
    limb(ctx, [s * 7.6, hipY - 15.5], [s * 9, hipY - 8], [s * 5.4, -8], 4.8, s > 0 ? look.shirtShade : look.shirt);
    ell(ctx, s * 5.4, -8, 2.6, 2.6, look.skin);
  }
  head(ctx, look, own, 0.6, hipY - 27, "front");
  ctx.fillStyle = own;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  rr(ctx, -5.8, hipY - 21.4, 12.8, 5.6, 2.8);
  ctx.fill();
  ctx.stroke();
}

/** The line flies only once the swing is done; the bobber then rides the water and rings it. */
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

function drawSleep(ctx: Ctx, at: Pt, clock: number) {
  ctx.fillStyle = "#fff";
  ctx.font = "700 11px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  for (let i = 0; i < 2; i++) {
    const rise = (clock * 0.6 + i * 0.5) % 1;
    ctx.globalAlpha = 1 - rise;
    ctx.fillText("z", at[0] + 9 + rise * 6, at[1] - 36 - rise * 14);
  }
  ctx.globalAlpha = 1;
}

export function drawFigure(ctx: Ctx, at: Pt, worn: Figure) {
  const f = { ...worn, look: dressed(worn.look, worn.color) };
  const { pose, dir } = f;
  const facing = dir === "left" ? -1 : 1;
  const scale = f.look.height;
  const shadow = 9.5 * scale;
  ell(ctx, at[0] + 1, at[1], shadow, 3.6 * scale, "rgba(20,12,6,.34)");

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
    hand = figSide(ctx, f);
  } else figFront(ctx, f, dir === "back");
  ctx.restore();

  if (pose.cart && dir === "front") drawHandCart(ctx, at[0] - 2, at[1] + 13, 1, pose.cartLoaded);
  if (hand && pose.tool === "rod") drawLine(ctx, at, facing, scale, hand, f);
  if (pose.sit) drawSleep(ctx, at, f.clock);
}

const LOAD_COLOR: Record<string, string> = { read: "#8c5b34", run: "#a8a398", web: "#7fb6d6", edit: "#d6b074", git: "#cdb27a" };

/** Far out only the silhouette reads. */
export function drawFarFigure(ctx: Ctx, at: Pt, own: Look, color: string, pose: Pose) {
  const look = dressed(own, color);
  const [x, y] = at;
  ell(ctx, x + 1, y, 8, 3, "rgba(20,12,6,.35)");
  ctx.fillStyle = look.pants;
  ctx.beginPath();
  ctx.roundRect(x - 6, y - 12, 5.4, 12, 1.5);
  ctx.roundRect(x + 0.6, y - 12, 5.4, 12, 1.5);
  ctx.fill();
  ctx.fillStyle = look.shirt;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 1;
  rr(ctx, x - 7.5, y - 28, 15, 19, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  rr(ctx, x - 7.5, y - 17, 15, 6, 1.6);
  ctx.fill();
  rr(ctx, x - 6.2, y - 31.5, 12.4, 4.6, 2.3);
  ctx.fill();
  ell(ctx, x, y - 36, 7, 7, look.skin);
  ctx.strokeStyle = OUTLINE;
  ctx.beginPath();
  ctx.arc(x, y - 36, 7, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = look.hair;
  ctx.beginPath();
  ctx.arc(x, y - 37, 7.3, Math.PI, Math.PI * 2);
  ctx.fill();
  if (look.hat) {
    ctx.fillStyle = look.hatColor;
    ctx.beginPath();
    ctx.ellipse(x, y - 40.5, look.hatKind === 0 ? 10 : 8, 2.6, 0, 0, Math.PI * 2);
    ctx.fill();
    rr(ctx, x - 5.6, y - 47, 11.2, 7, [5, 5, 1, 1]);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.fillRect(x - 5.6, y - 42.6, 11.2, 2);
  }
  const carried = pose.cart ? "git" : pose.load;
  if (carried) {
    ctx.fillStyle = LOAD_COLOR[carried]!;
    ctx.strokeStyle = OUTLINE;
    rr(ctx, x - 17, y - 26, 11, 8, 3);
    ctx.fill();
    ctx.stroke();
  }
}
