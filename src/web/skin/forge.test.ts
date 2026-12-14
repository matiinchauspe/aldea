import { describe, expect, test } from "bun:test";
import { buildVillage, type Village, type Workshop } from "../../model/village";
import { forgeHits } from "./forge";
import { iso } from "./iso";
import { apprenticeSpots, FORGE_BODY, FORGE_YARD, forgeBay, forgeMembers } from "./layout";
import { pick } from "./pick";

const tool = (project: string, index: number): Workshop => ({
  project,
  name: project,
  plot: { x: -7.5 + (index % 4) * 5, y: -11.5 + Math.floor(index / 4) * 4 },
  inForge: true,
  tier: "cabin",
});

const TOOLS = ["yunque", "fragua", "crisol", "tenaza", "buril"].map(tool);

describe("the Forge's bays", () => {
  test("for any number of tools the bays sit side by side inside the building", () => {
    for (let count = 1; count <= 8; count++) {
      const bays = Array.from({ length: count }, (_, i) => forgeBay(i, count));
      expect(bays[0]!.x0).toBeGreaterThanOrEqual(FORGE_BODY.x);
      expect(bays[count - 1]!.x1).toBeLessThanOrEqual(FORGE_BODY.x + FORGE_BODY.w);
      for (let i = 1; i < count; i++) expect(bays[i]!.x0).toBeCloseTo(bays[i - 1]!.x1);
    }
  });

  test("the tools line up in slot order however the board hands them over", () => {
    const shuffled = [TOOLS[3]!, TOOLS[0]!, TOOLS[4]!, TOOLS[2]!, TOOLS[1]!];
    expect(forgeMembers(shuffled).map((w) => w.project)).toEqual(TOOLS.map((w) => w.project));
  });

  test("only the Forge's own tools have a bay", () => {
    const house = { ...tool("reservee", 9), inForge: false };
    expect(forgeMembers([house, ...TOOLS])).toHaveLength(5);
  });
});

describe("clicking the Forge", () => {
  const hits = forgeHits(TOOLS, 0);
  const frontWall = (bay: { x0: number; x1: number }) => iso((bay.x0 + bay.x1) / 2, FORGE_BODY.y + FORGE_BODY.d, 10);

  test("each tool's stretch of the wall reaches that project", () => {
    TOOLS.forEach((workshop, i) => {
      const [x, y] = frontWall(forgeBay(i, TOOLS.length));
      expect(pick(x, y, [], hits)).toEqual({ kind: "workshop", workshop });
    });
  });

  test("the yard in front of the building reaches nothing", () => {
    const [x, y] = iso(0, FORGE_YARD.y1 - 1);
    expect(pick(x, y, [], hits)).toBeUndefined();
  });

  test("an open Forge keeps every bay clickable", () => {
    const open = forgeHits(TOOLS, 1);
    TOOLS.forEach((workshop, i) => {
      const [x, y] = iso((forgeBay(i, TOOLS.length).x0 + forgeBay(i, TOOLS.length).x1) / 2, FORGE_BODY.y + FORGE_BODY.d - 0.5, 4);
      expect(pick(x, y, [], open)).toEqual({ kind: "workshop", workshop });
    });
  });
});

describe("the people of the Forge", () => {
  const village: Village = {
    workshops: TOOLS,
    outskirts: { x: -20, y: 20 },
    rings: 1,
    apprentices: TOOLS.flatMap((w) =>
      [0, 1, 2].map((n) => ({
        id: `${w.project}-${n}`,
        project: w.project,
        place: "workshop" as const,
        nameplate: w.project,
        facts: { ended: false, waitingForHuman: false },
      })),
    ),
  };

  test("everyone stands in the yard, in front of the building and never inside it", () => {
    for (const spot of apprenticeSpots(village).values()) {
      expect(spot.y).toBeGreaterThan(FORGE_BODY.y + FORGE_BODY.d);
      expect(spot.y).toBeLessThan(FORGE_YARD.y1);
      expect(spot.x).toBeGreaterThan(FORGE_YARD.x0);
      expect(spot.x).toBeLessThan(FORGE_YARD.x1);
    }
  });

  test("each stands before their own tool's bay", () => {
    const spots = apprenticeSpots(village);
    TOOLS.forEach((w, i) => {
      const bay = forgeBay(i, TOOLS.length);
      const spot = spots.get(`${w.project}-0`)!;
      expect(spot.x).toBeGreaterThan(bay.x0 - 0.5);
      expect(spot.x).toBeLessThan(bay.x1);
    });
  });

  test("the model's own Forge workshops get a bay too", () => {
    const built = buildVillage({ sessions: [{ id: "s", project: "yunque" }] }, {
      sheet: new Map([["yunque", { forge: true }]]),
      slots: {},
      commits: {},
      outside: new Set(),
    });
    expect(forgeMembers(built.workshops).map((w) => w.project)).toEqual(["yunque"]);
  });
});
