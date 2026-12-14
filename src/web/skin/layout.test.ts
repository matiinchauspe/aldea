import { describe, expect, test } from "bun:test";
import { board } from "../../model/fixtures";
import { buildVillage, type Workshop } from "../../model/village";
import { entrance, footprintOf, islandRadius, SQUARE_HALF, squareSpot, standingSpot, styleFor, STYLES } from "./layout";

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

  test("a project keeps its style across tiers while the building grows", () => {
    const cabin = footprintOf(workshop({ tier: "cabin", building: "house" }));
    const hall = footprintOf(workshop({ tier: "hall", building: "house" }));
    expect(styleFor(workshop({ tier: "cabin", building: "house" }))).toBe(styleFor(workshop({ tier: "hall", building: "house" })));
    expect(hall.w).toBeGreaterThan(cabin.w);
    expect(hall.H).toBeGreaterThan(cabin.H);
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
