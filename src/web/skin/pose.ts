import type { Activity } from "../../model/activity";
import type { SessionState } from "../../model/sessionstate";
import type { Pt } from "./iso";

export type Tool = "axe" | "pick" | "rod" | "hammer" | "ledger" | "bow";
export type Dir = "front" | "back" | "left" | "right";

export const TOOL_OF: Record<Activity, Tool> = { read: "axe", run: "pick", web: "rod", edit: "hammer", git: "ledger", hunt: "bow" };

export interface Trip {
  activity: Activity;
  loaded: boolean;
}

export type Mode =
  | { kind: "stand" }
  | { kind: "wait" }
  | { kind: "sit" }
  | { kind: "work"; activity: Activity }
  | { kind: "walk"; activity?: Activity; loaded: boolean };

/** `gather` is the work itself, so only the legs and the drop change how the body stands. */
export type CarryPhase = "gather" | "out" | "drop" | "back";

export function modeOf(input: { state: SessionState; walking: boolean; trip?: Trip; atWork?: Activity; carry?: CarryPhase }): Mode {
  if (input.walking) return { kind: "walk", activity: input.trip?.activity, loaded: input.trip?.loaded ?? false };
  if (input.carry === "out" || input.carry === "back") return { kind: "walk", activity: input.atWork, loaded: input.carry === "out" };
  if (input.carry === "drop") return { kind: "stand" };
  if (input.state === "waiting") return { kind: "wait" };
  if (input.state === "stalled") return { kind: "sit" };
  return input.atWork ? { kind: "work", activity: input.atWork } : { kind: "stand" };
}

/** `dx`, `dy` are the screen vector of travel, not world tiles. */
export function directionOf(dx: number, dy: number): Dir {
  if (Math.hypot(dx, dy) < 1e-6) return "front";
  const angle = Math.atan2(dy, dx);
  if (angle > 0.95 && angle < 2.2) return "front";
  if (angle < -0.95 && angle > -2.2) return "back";
  return Math.abs(angle) < Math.PI / 2 ? "right" : "left";
}

export interface Pose {
  moving: boolean;
  gait: number;
  stride: number;
  bob: number;
  breathe: number;
  lean: number;
  stance: number;
  armNear: number;
  armFar: number;
  bendNear: number;
  bendFar: number;
  /** A hand held at a point on the torso (hip at origin) instead of swinging free. */
  reachNear?: Pt;
  reachFar?: Pt;
  tool?: Tool;
  toolAngle?: number;
  load?: Activity;
  cart: boolean;
  cartLoaded: boolean;
  wave: boolean;
  sit: boolean;
  cast?: number;
}

const LOAD_NEAR: Partial<Record<Activity, Pt>> = { read: [-2, -18.5], run: [3.5, -11.5], web: [-0.5, -20.3], edit: [-3, -19.5], hunt: [-0.5, -20.3] };
const LOAD_FAR: Partial<Record<Activity, Pt>> = { read: [-9, -17.5], edit: [-9, -18.5] };

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** `t` is seconds, `phase` in [0, 1) offsets this body from the next one. */
export function poseOf(mode: Mode, t: number, gait: number, phase: number): Pose {
  const walking = mode.kind === "walk";
  const clock = t + phase * 10;
  const pose: Pose = {
    moving: walking,
    gait,
    stride: walking ? 1 : 0,
    bob: walking ? Math.abs(Math.sin(gait)) * 1.5 : 0,
    breathe: walking ? 0 : Math.sin(clock * 2.2) * 0.5,
    lean: walking ? 0.06 : 0,
    stance: 0.08,
    armNear: walking ? -Math.sin(gait) * 0.55 : 0.07,
    armFar: walking ? Math.sin(gait) * 0.55 : -0.05,
    bendNear: 0.3,
    bendFar: 0.3,
    cart: false,
    cartLoaded: true,
    wave: false,
    sit: false,
  };

  if (mode.kind === "sit") pose.sit = true;
  else if (mode.kind === "wait") pose.wave = true;
  else if (mode.kind === "walk" && mode.activity === "git") {
    pose.cart = true;
    pose.cartLoaded = mode.loaded;
    pose.lean = 0.12;
    pose.reachNear = pose.reachFar = [7, -3.5];
    pose.armNear = pose.armFar = 0.45;
    pose.bendNear = pose.bendFar = 0.05;
  } else if (mode.kind === "walk" && mode.activity && mode.loaded) {
    pose.load = mode.activity;
    pose.lean = 0.14;
    pose.reachNear = LOAD_NEAR[mode.activity];
    pose.reachFar = LOAD_FAR[mode.activity];
    pose.armFar = 0.12;
    pose.bendFar = 0.25;
  } else if (mode.kind === "walk" && mode.activity) {
    pose.tool = TOOL_OF[mode.activity];
    pose.armNear = 0.35;
    pose.bendNear = 1.55;
    pose.toolAngle = 3.55;
  } else if (mode.kind === "work") swing(pose, mode.activity, clock, phase);
  return pose;
}

function swing(pose: Pose, activity: Activity, clock: number, phase: number) {
  pose.tool = TOOL_OF[activity];
  if (activity === "git") {
    pose.cart = true;
    const writing = Math.sin(clock * 4.2);
    pose.stance = 0.12;
    pose.armNear = 1.45 + Math.sin(clock * 2.1) * 0.14;
    pose.bendNear = 1.0;
    pose.armFar = 1.25 + writing * 0.65;
    pose.bendFar = 0.5;
    pose.lean = 0.05 + writing * 0.03;
    return;
  }
  if (activity === "web") {
    const ph = (clock / 7 + phase) % 1;
    const angle = ph < 0.1 ? lerp(1.35, 3.15, ease(ph / 0.1)) : ph < 0.17 ? lerp(3.15, 1.2, (ph - 0.1) / 0.07) : 1.38 + Math.sin(clock * 1.3) * 0.04;
    pose.stance = 0.1;
    pose.armNear = angle;
    pose.bendNear = 0.25;
    pose.armFar = angle - 0.3;
    pose.bendFar = 0.3;
    pose.cast = ph;
    pose.lean = ph < 0.1 ? -0.08 : ph < 0.17 ? 0.12 : 0.03;
    return;
  }
  if (activity === "hunt") {
    const ph = (clock / 3.2 + phase) % 1;
    const draw = ph < 0.4 ? ease(ph / 0.4) : ph < 0.62 ? 1 : ph < 0.66 ? 1 - (ph - 0.62) / 0.04 : 0;
    pose.stance = 0.16;
    pose.armNear = 1.62;
    pose.bendNear = 0.04;
    pose.armFar = 1.62 - 0.15 * draw;
    pose.bendFar = 0.2 + 1.5 * draw;
    pose.lean = ph >= 0.62 && ph < 0.7 ? -0.08 : -0.03 * draw;
    return;
  }
  const heavy = activity !== "edit";
  const period = activity === "edit" ? 0.62 : activity === "run" ? 1.15 : 1.3;
  const ph = (clock / period + phase) % 1;
  const rest = heavy ? 0.55 : 0.95;
  const up = heavy ? 3.45 : 2.7;
  const hit = heavy ? 1.2 : 1.4;
  const angle = ph < 0.62 ? lerp(rest, up, ease(ph / 0.62)) : ph < 0.72 ? lerp(up, hit, (ph - 0.62) / 0.1) : lerp(hit, rest, ease((ph - 0.72) / 0.28));
  pose.armNear = angle;
  pose.armFar = angle - 0.2;
  pose.bendNear = pose.bendFar = 0.12;
  pose.stance = 0.2;
  if (ph > 0.64 && ph < 0.78) pose.bob = -0.9;
  pose.lean = ph < 0.62 ? -0.1 * ease(ph / 0.62) : ph < 0.76 ? lerp(-0.1, 0.22, (ph - 0.62) / 0.14) : lerp(0.22, 0, (ph - 0.76) / 0.24);
}
