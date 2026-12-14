import { describe, expect, test } from "bun:test";
import { directionOf, modeOf, poseOf } from "./pose";

describe("mode of an apprentice", () => {
  test("Tenaza's state wins over the tool", () => {
    expect(modeOf({ state: "waiting", walking: false, atWork: "read" })).toEqual({ kind: "wait" });
    expect(modeOf({ state: "stalled", walking: false, atWork: "read" })).toEqual({ kind: "sit" });
  });

  test("a working apprentice at its site works its tool, elsewhere it stands", () => {
    expect(modeOf({ state: "working", walking: false, atWork: "edit" })).toEqual({ kind: "work", activity: "edit" });
    expect(modeOf({ state: "working", walking: false })).toEqual({ kind: "stand" });
  });

  test("walking carries the trip along, and a walk without one is plain", () => {
    expect(modeOf({ state: "working", walking: true, trip: { activity: "read", loaded: true } })).toEqual({ kind: "walk", activity: "read", loaded: true });
    expect(modeOf({ state: "working", walking: true })).toEqual({ kind: "walk", activity: undefined, loaded: false });
  });
});

describe("direction of travel", () => {
  test("down the screen faces the camera, up shows the back", () => {
    expect(directionOf(0, 5)).toBe("front");
    expect(directionOf(0, -5)).toBe("back");
  });
  test("sideways faces the way it goes", () => {
    expect(directionOf(5, 0)).toBe("right");
    expect(directionOf(-5, 0)).toBe("left");
  });
  test("standing still faces the camera", () => {
    expect(directionOf(0, 0)).toBe("front");
  });
});

describe("pose of an apprentice", () => {
  test("a loaded walk carries the load, a git walk pushes the cart empty out and full back", () => {
    expect(poseOf({ kind: "walk", activity: "web", loaded: true }, 0, 0, 0).load).toBe("web");
    expect(poseOf({ kind: "walk", activity: "git", loaded: false }, 0, 0, 0)).toMatchObject({ cart: true, cartLoaded: false });
    expect(poseOf({ kind: "walk", activity: "git", loaded: true }, 0, 0, 0)).toMatchObject({ cart: true, cartLoaded: true });
  });

  test("an unloaded walk carries its tool on the shoulder", () => {
    expect(poseOf({ kind: "walk", activity: "read", loaded: false }, 0, 0, 0).tool).toBe("axe");
  });

  test("each activity holds its own tool at work", () => {
    const tools = (["read", "run", "web", "edit", "git"] as const).map((activity) => poseOf({ kind: "work", activity }, 1, 0, 0).tool);
    expect(tools).toEqual(["axe", "pick", "rod", "hammer", "ledger"]);
  });

  test("the gesture moves over time and is offset by phase", () => {
    const at = (t: number, phase: number) => poseOf({ kind: "work", activity: "read" }, t, 0, phase).armNear;
    expect(at(0.3, 0)).not.toBe(at(0.6, 0));
    expect(at(0.3, 0)).not.toBe(at(0.3, 0.4));
  });

  test("a waiter waves and a sleeper sits", () => {
    expect(poseOf({ kind: "wait" }, 0, 0, 0).wave).toBe(true);
    expect(poseOf({ kind: "sit" }, 0, 0, 0).sit).toBe(true);
  });

  test("the line only flies once the cast is done", () => {
    const casts = [0, 0.05, 0.12, 0.3, 0.7].map((p) => poseOf({ kind: "work", activity: "web" }, p * 7, 0, 0).cast ?? -1);
    expect(casts.every((c) => c >= 0 && c < 1)).toBe(true);
  });
});
