import type { Activity } from "../../model/activity";
import type { Tool } from "./pose";

type Ctx = CanvasRenderingContext2D;

/** A dark brown outline reads on grass, road and roof alike, where pure black looks cut out. */
export const OUTLINE = "rgba(28,17,9,.62)";

export function ell(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
}

export function rr(ctx: Ctx, x: number, y: number, w: number, h: number, radius: number | number[]) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
}

export function limb(ctx: Ctx, from: readonly [number, number], mid: readonly [number, number], to: readonly [number, number], width: number, color: string) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(from[0], from[1]);
  ctx.lineTo(mid[0], mid[1]);
  ctx.lineTo(to[0], to[1]);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = width + 1.8;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

/** Two-bone IK with the elbow always on the lower side, so a raised arm never folds up over the head. */
export function reach(sx: number, sy: number, tx: number, ty: number, upper: number, lower: number): [[number, number], [number, number]] {
  let dx = tx - sx;
  let dy = ty - sy;
  let d = Math.hypot(dx, dy);
  const far = upper + lower - 0.05;
  if (d > far) {
    dx *= far / d;
    dy *= far / d;
    d = far;
  }
  if (d < 1) d = 1;
  const base = Math.atan2(dy, dx);
  const bend = Math.acos(Math.max(-1, Math.min(1, (upper * upper + d * d - lower * lower) / (2 * upper * d))));
  const a: [number, number] = [sx + Math.cos(base + bend) * upper, sy + Math.sin(base + bend) * upper];
  const b: [number, number] = [sx + Math.cos(base - bend) * upper, sy + Math.sin(base - bend) * upper];
  return [a[1] > b[1] ? a : b, [sx + dx, sy + dy]];
}

/** Drawn with the grip at the origin and the tool pointing up the screen. */
export function toolShape(ctx: Ctx, tool: Tool) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (tool === "rod") {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, 4);
    ctx.lineTo(0, -34);
    ctx.stroke();
    ctx.strokeStyle = "#7a5530";
    ctx.lineWidth = 1.9;
    ctx.stroke();
    ell(ctx, 0, -1, 2.6, 2.6, "#b9b2a3");
    return;
  }
  if (tool === "bow") {
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(-13, 2);
    ctx.quadraticCurveTo(0, -9, 13, 2);
    ctx.stroke();
    ctx.strokeStyle = "#7a5028";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = "#e9e1cc";
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(-13, 2);
    ctx.lineTo(13, 2);
    ctx.stroke();
    return;
  }
  if (tool === "ledger") {
    ctx.fillStyle = "#6e4326";
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.9;
    rr(ctx, -5, -14, 10, 14, 1.6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#f1e6c8";
    ctx.fillRect(-3.6, -12.6, 7.8, 11.2);
    ctx.strokeStyle = "rgba(90,60,30,.55)";
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      ctx.moveTo(-2.6, -10.4 + i * 2.6);
      ctx.lineTo(3.4, -10.4 + i * 2.6);
    }
    ctx.stroke();
    ctx.fillStyle = "#c0392b";
    ctx.fillRect(2, -14, 1.6, 5);
    return;
  }
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 4.4;
  ctx.beginPath();
  ctx.moveTo(0, 4);
  ctx.lineTo(0, -19);
  ctx.stroke();
  ctx.strokeStyle = "#8a5c35";
  ctx.lineWidth = 2.8;
  ctx.stroke();
  if (tool === "axe") {
    ctx.fillStyle = "#d3d7dd";
    ctx.beginPath();
    ctx.moveTo(0.5, -19.5);
    ctx.lineTo(8.5, -23);
    ctx.lineTo(10, -9);
    ctx.lineTo(0.5, -12.5);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#4b4f55";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,.8)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(9.4, -21);
    ctx.lineTo(10.4, -10.5);
    ctx.stroke();
  } else if (tool === "pick") {
    ctx.strokeStyle = "#41454a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-11, -12.5);
    ctx.quadraticCurveTo(0, -22, 11, -12.5);
    ctx.stroke();
    ctx.strokeStyle = "#b2b8be";
    ctx.lineWidth = 3.2;
    ctx.stroke();
  } else if (tool === "hammer") {
    ctx.fillStyle = "#5d626a";
    ctx.strokeStyle = "#2a2d31";
    ctx.lineWidth = 1;
    rr(ctx, -6, -25, 12, 8.4, 1.8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,.28)";
    ctx.fillRect(-5, -24, 10, 2);
  }
}

function log(ctx: Ctx, x0: number, y: number, length: number, thick: number, color: string) {
  ctx.fillStyle = color;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  rr(ctx, x0, y, length, thick, thick / 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(40,22,10,.35)";
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.moveTo(x0 + 3, y + thick * 0.35);
  ctx.lineTo(x0 + length - 4, y + thick * 0.35);
  ctx.moveTo(x0 + 4, y + thick * 0.7);
  ctx.lineTo(x0 + length - 3, y + thick * 0.7);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x0 + length - 0.5, y + thick / 2, thick * 0.3, thick / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = "#ebcb92";
  ctx.fill();
  ctx.strokeStyle = "#9a6e3c";
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ell(ctx, x0 + length - 0.5, y + thick / 2, thick * 0.12, thick * 0.2, "rgba(120,80,40,.55)");
}

function plank(ctx: Ctx, x0: number, y: number, length: number, thick: number, color: string) {
  ctx.fillStyle = color;
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  rr(ctx, x0, y, length, thick, 1);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(120,80,40,.45)";
  ctx.fillRect(x0 + length - 3.4, y + thick / 2 - 0.6, 1.2, 1.2);
  ctx.fillRect(x0 + 2.4, y + thick / 2 - 0.6, 1.2, 1.2);
}

function fish(ctx: Ctx, x: number, y: number, rot: number, bluer: boolean) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = bluer ? "#7fb6d6" : "#93c7e0";
  ctx.strokeStyle = "#3a5e72";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.9, 5.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#e8f3f8";
  ctx.beginPath();
  ctx.ellipse(0.9, 0.6, 1.2, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = bluer ? "#5f98b9" : "#6faacb";
  ctx.beginPath();
  ctx.moveTo(0, 4.8);
  ctx.lineTo(-3.4, 9);
  ctx.lineTo(3.4, 9);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ell(ctx, 0, -3.2, 0.8, 0.8, "#1d2a33");
  ctx.restore();
}

function hare(ctx: Ctx, x: number, y: number, darker: boolean) {
  ctx.strokeStyle = "#cfc7b2";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(x, y - 4);
  ctx.lineTo(x, y);
  ctx.stroke();
  ctx.save();
  ctx.translate(x, y + 5);
  ctx.fillStyle = darker ? "#8a6a4a" : "#a5845f";
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.ellipse(0, 0, 2.6, 5.2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-0.9, 6.6, 0.8, 2.4, 0.2, 0, Math.PI * 2);
  ctx.ellipse(0.9, 6.6, 0.8, 2.4, -0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function stone(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ell(ctx, x, y, r, r * 0.88, color);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.88, 0, 0, Math.PI * 2);
  ctx.stroke();
  ell(ctx, x - r * 0.3, y - r * 0.3, r * 0.35, r * 0.25, "rgba(255,255,255,.35)");
}

function basket(ctx: Ctx, x0: number, y0: number, w: number, h: number) {
  ctx.fillStyle = "#b0813f";
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.9;
  rr(ctx, x0, y0, w, h, [3, 3, 4.5, 4.5]);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(80,48,18,.5)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let i = 1; i < 4; i++) {
    ctx.moveTo(x0 + 1, y0 + (h * i) / 4);
    ctx.lineTo(x0 + w - 1, y0 + (h * i) / 4);
    ctx.moveTo(x0 + (w * i) / 4, y0 + 1);
    ctx.lineTo(x0 + (w * i) / 4, y0 + h - 1);
  }
  ctx.stroke();
  ctx.fillStyle = "#8a5f2c";
  rr(ctx, x0 - 0.8, y0 - 1.6, w + 1.6, 3, 1.5);
  ctx.fill();
  ctx.stroke();
}

/** Back toward -x. The quarry basket sits behind the body, so it is its own layer. */
export function loadBehind(ctx: Ctx, load: Activity) {
  if (load !== "run") return;
  basket(ctx, -18, -16.5, 12, 15);
  stone(ctx, -14.8, -21.4, 3.9, "#a6a196");
  stone(ctx, -9.6, -21.8, 3.5, "#8f8a80");
  stone(ctx, -12.4, -24.6, 3.1, "#bcb7ab");
}

export function loadSide(ctx: Ctx, load: Activity) {
  if (load === "read") {
    log(ctx, -17, -25, 22, 7, "#8c5b34");
    log(ctx, -16.5, -18.2, 21, 6.4, "#7a4c2a");
  } else if (load === "run") {
    ctx.strokeStyle = "#5a3b20";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-7, -16.5);
    ctx.lineTo(0, -18);
    ctx.lineTo(4.5, -10.5);
    ctx.stroke();
  } else if (load === "web") {
    pole(ctx, -19, -8.5, 7, -24.5);
    ctx.strokeStyle = "#cfc7b2";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-17.8, -9.5);
    ctx.lineTo(-17.8, -3);
    ctx.moveTo(-13.4, -12.2);
    ctx.lineTo(-13.4, -6);
    ctx.stroke();
    fish(ctx, -17.8, 1.5, 0.05, false);
    fish(ctx, -13.4, -0.5, -0.06, true);
  } else if (load === "hunt") {
    pole(ctx, -19, -8.5, 7, -24.5);
    hare(ctx, -17.8, -5.5, false);
    hare(ctx, -13.4, -8.2, true);
  } else if (load === "edit") {
    plank(ctx, -18, -24, 24, 3.6, "#d6b074");
    plank(ctx, -17, -20.6, 23, 3.6, "#c79f62");
    plank(ctx, -18.5, -17.2, 24, 3.6, "#d9b67c");
    ctx.fillStyle = "#efe4c4";
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 0.8;
    rr(ctx, -14, -28.2, 14, 4.2, 2.1);
    ctx.fill();
    ctx.stroke();
    ell(ctx, -0.2, -26.1, 1.4, 2.1, "#e2d3a8");
    ctx.fillStyle = "#b8322a";
    ctx.fillRect(-7, -28.2, 1.6, 4.2);
    ctx.strokeStyle = "#6b4a2b";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-6, -5);
    ctx.lineTo(-10, -9.5);
    ctx.stroke();
    ctx.fillStyle = "#5d626a";
    rr(ctx, -12.6, -12, 5.6, 3.4, 1);
    ctx.fill();
  }
}

function pole(ctx: Ctx, x0: number, y0: number, x1: number, y1: number) {
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 3.8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
  ctx.strokeStyle = "#8a5c35";
  ctx.lineWidth = 2.2;
  ctx.stroke();
}

export function loadAcross(ctx: Ctx, load: Activity, back: boolean) {
  const up = back ? 1 : 0;
  if (load === "read") {
    log(ctx, -13, -24 + 2 * up, 26, 6.8, "#8c5b34");
    log(ctx, -12.5, -17.4 + 2 * up, 25, 6.2, "#7a4c2a");
  } else if (load === "run") {
    basket(ctx, -9, -17, 18, 15);
    stone(ctx, -9.5, -20.5, 3.8, "#a6a196");
    stone(ctx, 9.5, -21, 3.6, "#8f8a80");
    stone(ctx, -6, -25, 3.2, "#bcb7ab");
  } else if (load === "web") {
    pole(ctx, -16, -17 + up, 14, -23 + up);
    ctx.strokeStyle = "#cfc7b2";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(-13.5, -17.6 + up);
    ctx.lineTo(-13.5, -10 + up);
    ctx.moveTo(-9, -18.5 + up);
    ctx.lineTo(-9, -12 + up);
    ctx.stroke();
    fish(ctx, -13.5, -4 + up, 0.05, false);
    fish(ctx, -9, -6.5 + up, -0.06, true);
  } else if (load === "hunt") {
    pole(ctx, -16, -17 + up, 14, -23 + up);
    hare(ctx, -13.5, -13.6 + up, false);
    hare(ctx, -9, -14.5 + up, true);
  } else if (load === "edit") {
    plank(ctx, -13, -23 + up, 26, 3.6, "#d6b074");
    plank(ctx, -12.5, -19.6 + up, 25, 3.6, "#c79f62");
    plank(ctx, -13.5, -16.2 + up, 27, 3.6, "#d9b67c");
  }
}

/** Pushed ahead of the apprentice, handle toward them. */
export function drawHandCart(ctx: Ctx, cx: number, cy: number, facing: number, loaded: boolean) {
  ctx.save();
  ctx.translate(cx, 0);
  ctx.scale(facing, 1);
  ell(ctx, 0, cy, 16, 4.6, "rgba(0,0,0,.25)");
  ctx.lineCap = "round";
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 4.4;
  ctx.beginPath();
  ctx.moveTo(-13, cy - 13);
  ctx.lineTo(-18, cy - 19.5);
  ctx.stroke();
  ctx.strokeStyle = "#6b4a2b";
  ctx.lineWidth = 2.6;
  ctx.stroke();
  if (loaded) {
    for (const [x, y, r, c] of [
      [-6.5, -23.5, 1.1, "#cdb27a"],
      [3.5, -22.5, 1, "#d9c08a"],
    ] as const) {
      ctx.fillStyle = c;
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(x, cy + y + 4, 5.6 * r, 6.4 * r, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#b89a62";
      ctx.beginPath();
      ctx.moveTo(x - 2.4, cy + y - 1.4);
      ctx.lineTo(x + 2.4, cy + y - 1.4);
      ctx.lineTo(x + 1.2, cy + y - 4.4);
      ctx.lineTo(x - 1.2, cy + y - 4.4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#6a4a2a";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x - 2.6, cy + y - 1.4);
      ctx.lineTo(x + 2.6, cy + y - 1.4);
      ctx.stroke();
    }
    ell(ctx, 9.5, cy - 20.5, 3.4, 3.1, "#c0392b");
    ell(ctx, 8, cy - 22.6, 2.4, 2.2, "#d8482f");
    ell(ctx, 11, cy - 22.2, 2.3, 2.1, "#a8c24a");
  }
  ctx.fillStyle = "#8a5d38";
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 0.9;
  rr(ctx, -14, cy - 18, 27, 10, 2.5);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = "rgba(40,22,10,.4)";
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  ctx.moveTo(-14, cy - 13);
  ctx.lineTo(13, cy - 13);
  ctx.stroke();
  ctx.fillStyle = "#6b4426";
  ctx.fillRect(-14, cy - 18, 27, 2.4);
  ell(ctx, 0, cy - 7, 7.2, 7.2, "#3b2616");
  ell(ctx, 0, cy - 7, 5.2, 5.2, "#8a6238");
  ctx.strokeStyle = "#4a3020";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-5, cy - 7);
  ctx.lineTo(5, cy - 7);
  ctx.moveTo(0, cy - 12);
  ctx.lineTo(0, cy - 2);
  ctx.moveTo(-3.5, cy - 10.5);
  ctx.lineTo(3.5, cy - 3.5);
  ctx.moveTo(3.5, cy - 10.5);
  ctx.lineTo(-3.5, cy - 3.5);
  ctx.stroke();
  ell(ctx, 0, cy - 7, 1.8, 1.8, "#cfb07a");
  ctx.restore();
}
