import { describe, expect, test } from "bun:test";
import { CLEARANCE, edgeArrows, insetsFor, type Insets } from "./edge";

const size = { width: 1000, height: 600 };
const none: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

describe("edge arrows", () => {
  test("a target on screen gets none", () => {
    expect(edgeArrows([{ id: "a", at: [500, 300] }, { id: "b", at: [0, 600] }], size, none)).toEqual([]);
  });

  test("a target off the right edge points right from the right border", () => {
    const [arrow] = edgeArrows([{ id: "a", at: [2500, 300] }], size, none);
    expect(arrow!.x).toBeCloseTo(1000);
    expect(arrow!.y).toBeCloseTo(300);
    expect(arrow!.angle).toBeCloseTo(0);
  });

  test("a diagonal target lands on the border along the line to it", () => {
    const [arrow] = edgeArrows([{ id: "a", at: [-500, -300] }], size, none);
    expect(arrow!.x).toBeCloseTo(0);
    expect(arrow!.y).toBeCloseTo(0);
  });

  test("every arrow points outward from the edge it sits on", () => {
    const outward = [
      { at: [2500, 300], angle: 0 },
      { at: [-900, 300], angle: Math.PI },
      { at: [500, 1900], angle: Math.PI / 2 },
      { at: [500, -900], angle: -Math.PI / 2 },
      { at: [1800, 1500], angle: Math.PI / 2 },
    ] as const;
    for (const { at, angle } of outward) expect(edgeArrows([{ id: "a", at: [...at] }], size, none)[0]!.angle).toBeCloseTo(angle);
  });

  test("targets on one edge group into one arrow with a count", () => {
    const below = Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, at: [200 + i * 100, 900 + i * 40] as [number, number] }));
    const arrows = edgeArrows([...below, { id: "r", at: [2500, 300] }], size, none);
    expect(arrows).toHaveLength(2);
    const bottom = arrows.find((a) => a.angle > 1)!;
    expect(bottom.count).toBe(6);
    expect(bottom.y).toBeCloseTo(600);
    const right = arrows.find((a) => a.angle === 0)!;
    expect(right.count).toBe(1);
    expect(right.id).toBe("r");
  });

  test("a group's arrow names the target nearest the view's centre", () => {
    const [arrow] = edgeArrows([{ id: "far", at: [3000, 300] }, { id: "near", at: [1200, 300] }, { id: "mid", at: [2000, 300] }], size, none);
    expect(arrow!.id).toBe("near");
  });

  test("the arrow stays inside the insets, clear of the chrome", () => {
    const insets: Insets = { top: 80, right: 30, bottom: 60, left: 30 };
    for (const at of [[-900, -900], [1900, -50], [500, 1500], [-40, 300]] as const) {
      const [arrow] = edgeArrows([{ id: "a", at: [...at] }], size, insets);
      expect(arrow!.x).toBeGreaterThanOrEqual(insets.left - 1e-6);
      expect(arrow!.x).toBeLessThanOrEqual(size.width - insets.right + 1e-6);
      expect(arrow!.y).toBeGreaterThanOrEqual(insets.top - 1e-6);
      expect(arrow!.y).toBeLessThanOrEqual(size.height - insets.bottom + 1e-6);
    }
  });
});

describe("a target hidden under the chrome counts as off screen", () => {
  const view = { width: 1440, height: 844 };
  const insets: Insets = { top: 30, right: 424, bottom: 386, left: 34 };
  const cover = { right: 392, bottom: 354 };

  test("one under the open workshop panel gets an arrow on the right", () => {
    const [arrow] = edgeArrows([{ id: "a", at: [1300, 300] }], view, insets, cover);
    expect(arrow?.angle).toBeCloseTo(0);
  });

  test("one under the open terminal gets an arrow at the bottom", () => {
    const [arrow] = edgeArrows([{ id: "a", at: [600, 700] }], view, insets, cover);
    expect(arrow?.angle).toBeCloseTo(Math.PI / 2);
  });

  test("one in the uncovered part of the view still gets none", () => {
    expect(edgeArrows([{ id: "a", at: [600, 300] }], view, insets, cover)).toEqual([]);
  });

  test("a view narrower than its insets never puts the arrow on the far side of the centre", () => {
    const narrow = { width: 400, height: 600 };
    const wide: Insets = { top: 30, right: 424, bottom: 60, left: 34 };
    const [arrow] = edgeArrows([{ id: "a", at: [-500, 100] }], narrow, wide);
    expect(arrow!.angle).toBeCloseTo(Math.PI);
    expect(arrow!.y).toBeLessThanOrEqual(wide.top + (narrow.height - wide.top - wide.bottom) / 2);
  });
});

describe("insets for the chrome", () => {
  const view = { width: 1440, height: 844 };

  test("a right-hand panel pushes the right edge in past its width", () => {
    const panel = { left: 1440 - 392, top: 0, right: 1440, bottom: 844 };
    expect(insetsFor(view, [panel]).right).toBe(392 + CLEARANCE);
  });

  test("the log and the key hints push the bottom edge above them, and not the sides", () => {
    const log = { left: 12, top: 778, right: 372, bottom: 832 };
    const hints = { left: 900, top: 800, right: 1428, bottom: 832 };
    const insets = insetsFor(view, [log, hints]);
    expect(insets.bottom).toBe(844 - 778 + CLEARANCE);
    expect(insets.left).toBe(34);
    expect(insets.right).toBe(64);
  });

  test("the zoom buttons push the right edge in, but only as far as they reach", () => {
    expect(insetsFor(view, [{ left: 1394, top: 54, right: 1428, bottom: 152 }]).right).toBe(46 + CLEARANCE);
  });

  test("arrows parked on the inset view stay clear of every piece of chrome", () => {
    const chrome = [
      { left: 1440 - 392, top: 0, right: 1440, bottom: 844 },
      { left: 12, top: 778, right: 372, bottom: 832 },
      { left: 600, top: 800, right: 1000, bottom: 832 },
    ];
    const insets = insetsFor(view, chrome);
    for (const at of [[-900, -900], [3000, 200], [700, 2400], [-200, 500], [3000, 3000]] as const) {
      const [arrow] = edgeArrows([{ id: "a", at: [...at] }], view, insets);
      for (const rect of chrome) {
        const clear = arrow!.x < rect.left || arrow!.x > rect.right || arrow!.y < rect.top || arrow!.y > rect.bottom;
        expect(clear).toBe(true);
        expect(Math.hypot(Math.max(rect.left - arrow!.x, 0, arrow!.x - rect.right), Math.max(rect.top - arrow!.y, 0, arrow!.y - rect.bottom))).toBeGreaterThanOrEqual(CLEARANCE - 1e-6);
      }
    }
  });
});
