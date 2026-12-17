import { describe, expect, test } from "bun:test";
import { AMBIENT_FPS, gapOf, paceOf, TYPING_FPS, type Liveliness } from "./frames";

const idleDay: Liveliness = { reduced: false, lit: false, walks: 0, beats: 0, owned: 0, zoom: 1, typing: false, restless: () => false };

describe("the render loop asks for frames while something moves", () => {
  test("reduced motion never asks, whatever moves", () => {
    expect(paceOf({ ...idleDay, reduced: true, lit: true, walks: 3, restless: () => true })).toBe("rest");
  });

  test("a walk, a level-up beat, an owned apprentice, a restless one or a lit night each ask", () => {
    for (const over of [{ walks: 1 }, { beats: 1 }, { owned: 1 }, { lit: true }, { restless: () => true }]) {
      expect(paceOf({ ...idleDay, ...over, zoom: 0.2 })).toBe("every");
    }
  });

  test("by day with every apprentice working, the clouds, birds and smoke still ask, at the ambient pace", () => {
    expect(paceOf(idleDay)).toBe("ambient");
  });

  test("zoomed out to the far view, where ambient life is not drawn, an idle village rests", () => {
    expect(paceOf({ ...idleDay, zoom: 0.2 })).toBe("rest");
  });
});

describe("while the human types, the village steps aside for the keys", () => {
  test("a village that would draw every frame or at the ambient pace draws at the typing pace", () => {
    for (const over of [{ walks: 1 }, { lit: true }, { owned: 1 }, {}]) {
      expect(paceOf({ ...idleDay, ...over, typing: true })).toBe("typing");
    }
  });

  test("a village at rest stays at rest, and reduced motion still wins", () => {
    expect(paceOf({ ...idleDay, zoom: 0.2, typing: true })).toBe("rest");
    expect(paceOf({ ...idleDay, reduced: true, walks: 1, typing: true })).toBe("rest");
  });

  test("the typing pace still draws at least once a second, and slower than the ambient pace", () => {
    expect(TYPING_FPS).toBeGreaterThanOrEqual(1);
    expect(TYPING_FPS).toBeLessThan(AMBIENT_FPS);
  });
});

describe("the gap the loop leaves before its next frame", () => {
  test("every frame leaves none, the throttled paces leave their own, and rest asks for no frame", () => {
    expect(gapOf("every")).toBe(0);
    expect(gapOf("ambient")).toBe(1000 / AMBIENT_FPS);
    expect(gapOf("typing")).toBe(1000 / TYPING_FPS);
    expect(gapOf("rest")).toBeUndefined();
  });
});
