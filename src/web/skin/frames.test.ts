import { describe, expect, test } from "bun:test";
import { paceOf, type Liveliness } from "./frames";

const idleDay: Liveliness = { reduced: false, lit: false, walks: 0, beats: 0, owned: 0, zoom: 1, restless: () => false };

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
