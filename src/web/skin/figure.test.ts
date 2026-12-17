import { describe, expect, test } from "bun:test";
import type { Activity } from "../../model/activity";
import { shade, tribeCloth } from "./colors";
import { drawFarFigure, drawFigure, type Figure } from "./figure";
import { lookOf, type Look } from "./look";
import { poseOf, type Dir, type Mode } from "./pose";

type M = [number, number, number, number, number, number];
const mul = (p: M, q: M): M => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3], p[0] * q[4] + p[2] * q[5] + p[4], p[1] * q[4] + p[3] * q[5] + p[5]];

function recorder() {
  const fills: string[] = [];
  let bad = 0;
  let m: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  const state: Record<string, unknown> = { fillStyle: "#000" };
  const methods: Record<string, (...a: never[]) => unknown> = {
    save: () => void stack.push(m),
    restore: () => void (m = stack.pop() ?? m),
    translate: (x: number, y: number) => void (m = mul(m, [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => void (m = mul(m, [x, 0, 0, y, 0, 0])),
    rotate: (r: number) => void (m = mul(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0])),
    getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
    fill: () => void fills.push(String(state.fillStyle)),
    fillRect: () => void fills.push(String(state.fillStyle)),
  };
  const ctx = new Proxy(state, {
    get(target, key) {
      if (typeof key === "string" && key in methods) return methods[key];
      if (typeof key === "string" && key in target) return target[key];
      return (...args: unknown[]) => {
        for (const a of args) if (typeof a === "number" && !Number.isFinite(a)) bad++;
      };
    },
    set(target, key, value) {
      target[key as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, fills, bad: () => bad };
}

const WORKSHOP = "#2e86de";
const own = (color: string) => new Set([tribeCloth(color), shade(color, 0.68), shade(tribeCloth(color), 1.22)]);
const DIRS: Dir[] = ["front", "back", "left", "right"];
const ACTIVITIES: Activity[] = ["read", "run", "web", "edit", "git", "hunt"];
const MODES: Mode[] = [
  { kind: "stand" },
  { kind: "wait" },
  { kind: "sit" },
  ...ACTIVITIES.map((activity) => ({ kind: "work" as const, activity })),
  ...ACTIVITIES.flatMap((activity) => [true, false].map((loaded) => ({ kind: "walk" as const, activity, loaded }))),
];

const withHead = (head: Look["head"]) => Array.from({ length: 400 }, (_, i) => `h${i}`).find((id) => lookOf(id).head === head)!;
const withPit = Array.from({ length: 400 }, (_, i) => `p${i}`).find((id) => lookOf(id).pit === "candle")!;

function draw(fig: Omit<Figure, "pose" | "clock">, mode: Mode = { kind: "stand" }) {
  const r = recorder();
  drawFigure(r.ctx, [100, 100], { ...fig, pose: poseOf(mode, 1.3, 0.7, 0.2), clock: 1.3 });
  return r;
}

describe("a working dwarf", () => {
  test("draws every pose, tool and load in all four directions, and far out, with finite numbers", () => {
    for (const id of ["a", "b", "c", withHead("helm"), withHead("knit"), withHead("band"), withPit]) {
      for (const mode of MODES) {
        for (const dir of DIRS) {
          for (const pit of [false, true]) {
            const r = draw({ look: lookOf(id), color: WORKSHOP, dir, pit, target: [160, 130] }, mode);
            expect(r.fills.length).toBeGreaterThan(10);
            expect(r.bad()).toBe(0);
          }
        }
        const far = recorder();
        drawFarFigure(far.ctx, [100, 100], lookOf(id), WORKSHOP, poseOf(mode, 1, 0.5, 0), true);
        expect(far.bad()).toBe(0);
      }
    }
  });

  test("the workshop colour does not dress the shirt or the jerkin", () => {
    for (const id of ["a", "b", "c", "d"]) {
      const look = lookOf(id);
      for (const dir of DIRS) {
        const fills = draw({ look, color: WORKSHOP, dir }).fills;
        expect(fills).toContain(look.jerkin.c);
        expect(fills).toContain(tribeCloth(WORKSHOP));
      }
      const front = draw({ look, color: WORKSHOP, dir: "front" }).fills;
      expect(front).toContain(look.shirt.c);
    }
  });

  test("only the belt, the headgear band and the knot tails take the workshop colour", () => {
    const tones = own(WORKSHOP);
    const count = (id: string, dir: Dir) => draw({ look: lookOf(id), color: WORKSHOP, dir }).fills.filter((c) => tones.has(c)).length;
    // Belt: band, lower and upper edge, buckle tongue; plus one band on the head; plus the tails and their knot.
    expect(count(withHead("hair"), "front")).toBe(4);
    expect(count(withHead("helm"), "front")).toBe(5);
    expect(count(withHead("hair"), "right")).toBe(6);
    expect(count(withHead("hair"), "back")).toBe(3);
  });

  test("two dwarves of one workshop differ in clothes and beard", () => {
    const pairs = Array.from({ length: 12 }, (_, i) => lookOf(`w${i}`)).map((l) => `${l.shirt.c}${l.jerkin.c}${l.beard.c}${l.style}`);
    expect(new Set(pairs).size).toBe(12);
  });

  test("a miner's lamp is collected for the night glow only where he works a pit, and not by day", () => {
    const look = lookOf(withPit);
    const lit = (pit: boolean, glows?: number[]) => {
      const r = recorder();
      drawFigure(r.ctx, [100, 100], { look, color: WORKSHOP, dir: "front", pit, glows, pose: poseOf({ kind: "stand" }, 0, 0, 0), clock: 0 });
      return glows;
    };
    expect(lit(true, [])!.length).toBe(2);
    expect(lit(false, [])!.length).toBe(0);
    expect(lit(true, undefined)).toBeUndefined();
    const crest = lit(true, [])!;
    expect(crest[1]!).toBeLessThan(100 - 40);
    expect(crest[1]!).toBeGreaterThan(100 - 60);
    const far: number[] = [];
    drawFarFigure(recorder().ctx, [100, 100], look, WORKSHOP, poseOf({ kind: "stand" }, 0, 0, 0), true, far);
    expect(far.length).toBe(2);
  });
});
