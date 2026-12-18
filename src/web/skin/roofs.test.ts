import { describe, expect, test } from "bun:test";
import type { Apprentice, Workshop } from "../../model/village";
import { buildingHit, OPEN_STUB, ROOF_LIFT, silhouetteOf } from "./buildings";
import { inPolygon, iso } from "./iso";
import { footprintOf, styleFor } from "./layout";
import { hovered, pick } from "./pick";
import { easeOpen, opensFor } from "./roofs";

const yunque: Workshop = { project: "yunque", name: "yunque", plot: { x: 0, y: 0 }, inForge: false, tier: "cabin" };
const f = footprintOf(yunque);
const front = (z: number) => iso(f.x + f.w / 2, f.y + f.d, z);
/** Just inside the back corner, the silhouette's highest point. */
const back = (z: number) => iso(f.x + 0.05, f.y + 0.05, z);

describe("easeOpen", () => {
  test("closes 1 - exp(-7·dt) of the gap each step", () => {
    expect(easeOpen(0, 1, 0.01)).toBeCloseTo(1 - Math.exp(-0.07), 10);
    expect(easeOpen(0.5, 0, 0.02)).toBeCloseTo(0.5 * Math.exp(-0.14), 10);
  });

  test("two 120Hz frames land where one 60Hz frame does", () => {
    expect(easeOpen(easeOpen(0.2, 1, 1 / 120), 1, 1 / 120)).toBeCloseTo(easeOpen(0.2, 1, 1 / 60), 12);
  });

  test("opens 95% of the way in about 0.4s, as the prototype does", () => {
    let open = 0;
    let t = 0;
    while (open < 0.95) {
      open = easeOpen(open, 1, 1 / 60);
      t += 1 / 60;
    }
    expect(t).toBeGreaterThan(0.38);
    expect(t).toBeLessThan(0.46);
  });

  test("a stalled frame jumps no further than the prototype's 50ms cap", () => {
    expect(easeOpen(0, 1, 2)).toBeCloseTo(1 - Math.exp(-0.35), 10);
  });

  test("settles exactly on the target once within reach", () => {
    expect(easeOpen(0.998, 1, 1 / 60)).toBe(1);
    expect(easeOpen(0.002, 0, 1 / 60)).toBe(0);
  });
});

describe("opensFor", () => {
  const none = { roofsOff: false, hover: undefined, selected: undefined, terminal: undefined };

  test("the R key, hover and selection each open a roof", () => {
    expect(opensFor({ ...none, roofsOff: true }, "yunque")).toBe(true);
    expect(opensFor({ ...none, hover: "yunque" }, "yunque")).toBe(true);
    expect(opensFor({ ...none, selected: "yunque" }, "yunque")).toBe(true);
    expect(opensFor(none, "yunque")).toBe(false);
  });

  test("a selected house closes while a terminal is open", () => {
    expect(opensFor({ ...none, selected: "yunque", terminal: "ana" }, "yunque")).toBe(false);
  });
});

describe("hovering an opening roof", () => {
  test("the pointer moving up the front 1px at a time never loses the house as its roof opens", () => {
    const [x, bottom] = front(0);
    const top = front(f.H + f.rh)[1];
    let open = 0;
    for (let y = bottom - 1; y > top; y -= 1) {
      const hover = hovered(x, y, [], [buildingHit(yunque, f, open)]);
      expect(hover).toBe("yunque");
      open = easeOpen(open, opensFor({ roofsOff: false, hover, selected: undefined, terminal: undefined }, "yunque") ? 1 : 0, 1 / 120);
    }
    expect(open).toBeGreaterThan(0.9);
  });

  test("hover reaches 12px above the closed roof, as the prototype's does", () => {
    const hit = buildingHit(yunque, f, 1);
    expect(hovered(...back(f.H + f.rh + 11), [], [hit])).toBe("yunque");
    expect(hovered(...back(f.H + f.rh + 16), [], [hit])).toBeUndefined();
  });

  test("a person under the pointer holds no roof open", () => {
    const ana: Apprentice = { id: "ana", project: "yunque", place: "workshop", nameplate: "ana", facts: { ended: false, waitingForHuman: false } };
    const [x, y] = front(20);
    expect(hovered(x, y, [{ apprentice: ana, left: x - 5, right: x + 5, top: y - 5, bottom: y + 5 }], [buildingHit(yunque, f, 0)])).toBeUndefined();
  });
});

describe("clicking an open house", () => {
  test("only its 28px stub takes the click, so the cursor and the click agree above it", () => {
    const hit = buildingHit(yunque, f, 1);
    expect(pick(...back(OPEN_STUB - 2), { buildings: [hit] })).toEqual({ kind: "workshop", workshop: yunque });
    expect(pick(...back(OPEN_STUB + 4), { buildings: [hit] })).toBeUndefined();
    expect(hovered(...back(OPEN_STUB + 4), [], [hit])).toBe("yunque");
  });

  test("a half-open house still takes the click on its full height", () => {
    expect(inPolygon(buildingHit(yunque, f, 0.5).outline, ...back(f.H + f.rh - 2))).toBe(true);
  });
});

describe("what a lifting roof hides", () => {
  test("its shape rises with the roof as drawn, so a mark behind is not clipped below it", () => {
    const roofOf = (open: number) => silhouetteOf(f, styleFor(yunque), open)[1]!;
    const closed = roofOf(0);
    const lifting = roofOf(0.4);
    lifting.forEach(([px, py], i) => {
      expect(px).toBeCloseTo(closed[i]![0]);
      expect(py).toBeCloseTo(closed[i]![1] - 0.4 * ROOF_LIFT);
    });
  });
});
