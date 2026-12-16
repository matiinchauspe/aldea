import { describe, expect, test } from "bun:test";
import { board } from "../../model/fixtures";
import { buildVillage, NO_SOURCES, type Apprentice, type Workshop } from "../../model/village";
import { parseBoard } from "../../model/board";
import { pocketsFor } from "../../model/pockets";
import { bandRadius } from "../../model/rings";
import { entrance, gateOf, grownRadius, footprintOf, scaffoldSpot, islandRadius, OUTSKIRTS_HALF, SQUARE_HALF, squareSpot, standingSpot, styleFor, STYLES } from "./layout";
import { destinationOf, restAt, seatUnder } from "./sites";
import { HOLD, REST } from "./walks";

const workshop = (over: Partial<Workshop>): Workshop => ({
  project: "yunque",
  name: "yunque",
  plot: { x: 20, y: 10 },
  inForge: false,
  tier: "cabin",
  ...over,
});

describe("styles", () => {
  test("the sheet's edificio picks the style", () => {
    expect(styleFor(workshop({ building: "barn" }))).toBe(STYLES.barn);
  });

  test("an unknown edificio falls back to a style derived from the project, stable across calls", () => {
    const first = styleFor(workshop({ building: "castle" }));
    expect(styleFor(workshop({ building: "castle" }))).toBe(first);
    expect(Object.values(STYLES)).toContain(first);
  });

  test("a Forge project with no edificio is stone", () => {
    expect(styleFor(workshop({ inForge: true })).kind).toBe("forge");
  });

  test("every workshop style lays a plank floor; only the Forge is stone", () => {
    for (const style of Object.values(STYLES)) expect(style.floor).toBe(style.kind === "forge" ? "stone" : "plank");
  });

  test("a project keeps its style across tiers while the building grows", () => {
    const cabin = footprintOf(workshop({ tier: "cabin", building: "house" }));
    const hall = footprintOf(workshop({ tier: "hall", building: "house" }));
    expect(styleFor(workshop({ tier: "cabin", building: "house" }))).toBe(styleFor(workshop({ tier: "hall", building: "house" })));
    expect(hall.w).toBeGreaterThan(cabin.w);
    expect(hall.H).toBeGreaterThan(cabin.H);
  });

  test("a tier scales the walls by 0.64, 0.82 and 1, and lifts the roof further than the walls", () => {
    const fit = 0.92;
    for (const kind of Object.keys(STYLES) as (keyof typeof STYLES)[]) {
      const style = STYLES[kind];
      const sized = (tier: Workshop["tier"]) => footprintOf(workshop({ tier, building: kind }));
      for (const [tier, k, roof] of [["cabin", 0.64, 0.72], ["house", 0.82, 0.85], ["hall", 1, 1]] as const) {
        const f = sized(tier);
        expect(f.w).toBeCloseTo(style.w * k * fit);
        expect(f.d).toBeCloseTo(style.d * k * fit);
        expect(f.H).toBeCloseTo(style.H * k);
        expect(f.rh).toBeCloseTo(style.rh * roof);
      }
    }
  });
});

describe("standing spots", () => {
  test("apprentices stand in front of the door, beyond the front wall, at every tier", () => {
    for (const tier of ["cabin", "house", "hall"] as const) {
      const w = workshop({ tier, building: "barn" });
      const f = footprintOf(w);
      expect(standingSpot(w, 0).y).toBeGreaterThan(f.y + f.d);
    }
  });
});

describe("the Town Square", () => {
  test("a dozen apprentices waiting for a label all stand on the flagstones, each on its own spot", () => {
    const spots = Array.from({ length: 12 }, (_, i) => squareSpot(i));
    for (const spot of spots) expect(Math.max(Math.abs(spot.x), Math.abs(spot.y))).toBeLessThan(SQUARE_HALF);
    expect(new Set(spots.map((s) => `${s.x},${s.y}`)).size).toBe(12);
  });
});

describe("the way in", () => {
  test("the sign stands beyond every plot, on the camera's side of the village", () => {
    const village = buildVillage(board);
    const gate = entrance(village);
    expect(gate.x).toBeGreaterThan(0);
    expect(gate.y).toBeGreaterThan(0);
    for (const w of village.workshops) expect(Math.hypot(gate.x, gate.y)).toBeGreaterThan(Math.hypot(w.plot.x, w.plot.y));
    expect(islandRadius(village)).toBeGreaterThan(Math.max(gate.x, gate.y));
  });
});

describe("the island", () => {
  const sized = (n: number) =>
    buildVillage(parseBoard({ sessions: Array.from({ length: n }, (_, i) => ({ id: `s${i}`, project: `proj-${String(i).padStart(2, "0")}` })) })!, NO_SOURCES);

  test("is little more than the village it holds, and grows as workshops arrive", () => {
    const radii = [1, 4, 12, 30, 60].map((n) => islandRadius(sized(n)));
    expect(radii[2]).toBeLessThanOrEqual(35);
    for (let i = 1; i < radii.length; i++) expect(radii[i]).toBeGreaterThanOrEqual(radii[i - 1]!);
    expect(radii[4]).toBeGreaterThan(radii[2]!);
  });

  for (const n of [1, 4, 12, 30, 60]) {
    test(`still holds every plot, the Outskirts and every site of ${n}, with the gate beyond the outer lane`, () => {
      const v = sized(n);
      const R = islandRadius(v);
      for (const w of v.workshops) expect(Math.max(Math.abs(w.plot.x), Math.abs(w.plot.y)) + 3).toBeLessThan(R);
      expect(Math.max(Math.abs(v.outskirts.x), Math.abs(v.outskirts.y)) + OUTSKIRTS_HALF).toBeLessThan(R);
      for (const { at } of pocketsFor(v.rings)) expect(Math.max(Math.abs(at.x), Math.abs(at.y)) + 2).toBeLessThan(R);
      expect(Math.hypot(entrance(v).x, entrance(v).y)).toBeGreaterThanOrEqual(bandRadius(v.rings) + 2);
      // The scene stands the gate up only once its lamps are 1.5 inside the drawn island.
      for (const lamp of gateOf(v).lamps) expect(Math.max(Math.abs(lamp.x), Math.abs(lamp.y)) + 1.5).toBeLessThanOrEqual(R);
    });
  }
});

describe("where an apprentice is", () => {
  const live = buildVillage(
    { sessions: [{ id: "a", project: "yunque", lastTool: { name: "Edit", ts: new Date().toISOString() }, lastEventTs: new Date().toISOString() }], policy: { stallMinutes: 30, contextThresholdTokens: 200000 } },
    NO_SOURCES,
  );
  const workshops = new Map(live.workshops.map((w) => [w.project, w] as const));
  const standing = { x: 1, y: 1 };

  test("a working apprentice is at its scaffold, beside the building", () => {
    const { at, key } = destinationOf(live, live.apprentices[0]!, standing, new Date(), workshops);
    const w = live.workshops[0]!;
    expect(key).toBe("scaffold:yunque#0");
    expect(at.x).toBeGreaterThan(w.plot.x + footprintOf(w).w / 2);
  });

  const waiting = (a: Apprentice) => ({ ...a, facts: { ...a.facts, waitingForHuman: true } });
  const stalled = (a: Apprentice) => ({ ...a, facts: { ...a.facts, lastEventTs: new Date(Date.now() - 60 * 60_000).toISOString() } });

  describe("waiting on Matías", () => {
    const a = live.apprentices[0]!;
    const atWork = destinationOf(live, a, standing, new Date(), workshops);

    test("an apprentice at its spot when the wait begins stays on that spot, never at its door", () => {
      const held = destinationOf(live, waiting(a), standing, new Date(), workshops, { was: atWork, here: atWork.at });
      expect(held).toEqual({ at: atWork.at, key: HOLD });
    });

    test("an apprentice mid-trip when the wait begins stays where it has got to", () => {
      const midTrip = { x: atWork.at.x + 0.7, y: atWork.at.y + 1.3 };
      expect(destinationOf(live, waiting(a), standing, new Date(), workshops, { was: atWork, here: midTrip })).toEqual({ at: midTrip, key: HOLD });
    });

    test("a wait already held keeps its place on every later village", () => {
      const held = { at: { x: 3, y: 4 }, key: HOLD };
      expect(destinationOf(live, waiting(a), standing, new Date(), workshops, { was: held, here: { x: 9, y: 9 } })).toEqual(held);
    });

    test("met already waiting, as after a reload, it is on its spot", () => {
      expect(destinationOf(live, waiting(a), standing, new Date(), workshops)).toEqual({ at: atWork.at, key: HOLD });
    });

    test("one with no work waits where it stands", () => {
      const idle = { ...waiting(a), work: undefined };
      expect(destinationOf(live, idle, standing, new Date(), workshops)).toEqual({ at: standing, key: HOLD });
    });
  });

  describe("stalled", () => {
    const a = live.apprentices[0]!;
    const atWork = destinationOf(live, a, standing, new Date(), workshops);
    const from = atWork.at;

    test("sits under the nearest tree within about three tiles", () => {
      const near = { x: from.x + 1.5, y: from.y - 1 };
      const nearer = { x: from.x - 1, y: from.y + 0.5 };
      const trees = [{ x: from.x + 2.8, y: from.y + 0.5 }, near, nearer];
      const rest = destinationOf(live, stalled(a), standing, new Date(), workshops, { was: atWork, here: from, trees: () => trees });
      expect(rest.key).toBe(REST);
      expect(rest.at).toEqual(seatUnder(nearer));
    });

    test("with no tree that near it sits on its spot", () => {
      const far = [{ x: from.x + 3.5, y: from.y }, { x: from.x, y: from.y - 4 }];
      expect(destinationOf(live, stalled(a), standing, new Date(), workshops, { was: atWork, here: from, trees: () => far })).toEqual({ at: from, key: REST });
    });

    test("never walks back into the village: met stalled, it sits by its own spot", () => {
      expect(destinationOf(live, stalled(a), standing, new Date(), workshops, { trees: () => [] })).toEqual({ at: from, key: REST });
    });

    test("a tree already taken sends the next one to the next tree, else its spot", () => {
      const tree = { x: from.x + 1, y: from.y };
      expect(restAt(from, [tree], [seatUnder(tree)])).toEqual(from);
      expect(restAt(from, [tree], [])).toEqual(seatUnder(tree));
    });

    test("seated, it keeps its seat on every later village", () => {
      const seat = { at: { x: 2, y: 2 }, key: REST };
      expect(destinationOf(live, stalled(a), standing, new Date(), workshops, { was: seat, here: { x: 9, y: 9 }, trees: () => [] })).toEqual(seat);
    });

    test("a wait that ends stalled rests by the place it waited", () => {
      const held = { at: { x: from.x + 6, y: from.y }, key: HOLD };
      expect(destinationOf(live, stalled(a), standing, new Date(), workshops, { was: held, here: held.at, trees: () => [] })).toEqual({ at: held.at, key: REST });
    });
  });

  test("scaffold spots do not stack", () => {
    const w = live.workshops[0]!;
    const spots = [0, 1, 2, 3, 4, 5].map((n) => scaffoldSpot(w, n));
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) expect(Math.hypot(spots[i]!.x - spots[j]!.x, spots[i]!.y - spots[j]!.y)).toBeGreaterThan(0.7);
  });
});

describe("the island growing", () => {
  test("a first sight shows the island at its size", () => {
    expect(grownRadius(undefined, 32, 0.016)).toBe(32);
  });

  test("it eases out toward a bigger island without overshooting, then settles on it", () => {
    let shown = 32;
    const seen: number[] = [];
    for (let i = 0; i < 180; i++) seen.push((shown = grownRadius(shown, 40, 1 / 60)));
    expect(seen[0]).toBeGreaterThan(32);
    expect(seen[0]).toBeLessThan(33);
    for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]!);
    expect(Math.max(...seen)).toBeLessThanOrEqual(40);
    expect(seen.at(-1)).toBe(40);
  });

  test("a smaller island is shown at once, since the ground is painted only to its size", () => {
    expect(grownRadius(40, 32, 1 / 60)).toBe(32);
  });
});
