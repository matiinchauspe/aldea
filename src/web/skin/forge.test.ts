import { describe, expect, test } from "bun:test";
import { buildVillage, forgePlot, NO_SOURCES, scatterPlot, slotPlot, type SlotBook, type Village, type Workshop } from "../../model/village";
import type { Badge } from "../../model/plates";
import { drawPlaque, forgeHits, HEARTH, instrumentOf, plaqueBox, plaquePills, type Station } from "./forge";
import { iso } from "./iso";
import { apprenticeSpots, FORGE_BODY, FORGE_DOOR, FORGE_YARD, forgeBay, forgeMembers, forgeStandingSpot, footprintOf, leanToAt, SQUARE_HALF } from "./layout";
import { pick } from "./pick";

const tool = (project: string, index: number): Workshop => ({
  project,
  name: project,
  plot: forgePlot(index),
  inForge: true,
  tier: "cabin",
});

const TOOLS = ["yunque", "tenaza", "crisol", "buril", "lima"].map(tool);
const front = FORGE_BODY.x + FORGE_BODY.w;
const mid = (bay: { y0: number; y1: number }) => (bay.y0 + bay.y1) / 2;

describe("where the Forge stands", () => {
  test("west of the Town Square, long side to it, as in the prototype", () => {
    expect(FORGE_BODY).toMatchObject({ x: -10.2, y: -5.5, w: 5, d: 11 });
    expect(front).toBeLessThan(-SQUARE_HALF);
    expect(FORGE_BODY.y + FORGE_BODY.d / 2).toBeCloseTo(0);
    expect(iso(FORGE_BODY.x + FORGE_BODY.w / 2, 0)[0]).toBeLessThan(iso(0, 0)[0]);
  });

  test("its cobbled yard lies between its door and the Square", () => {
    expect(FORGE_YARD.x0).toBeLessThan(FORGE_BODY.x);
    expect(FORGE_YARD.x1).toBeGreaterThan(front + 2);
    expect(FORGE_YARD.x1).toBeLessThan(-SQUARE_HALF);
    expect(FORGE_YARD.y0).toBeLessThan(FORGE_BODY.y);
    expect(FORGE_YARD.y1).toBeGreaterThan(FORGE_BODY.y + FORGE_BODY.d);
  });

  test("every Forge plot lies inside the building", () => {
    for (let i = 0; i < 8; i++) {
      const p = forgePlot(i);
      expect(p.x).toBeGreaterThan(FORGE_BODY.x);
      expect(p.x).toBeLessThan(front);
      expect(p.y).toBeGreaterThan(FORGE_BODY.y);
      expect(p.y).toBeLessThan(FORGE_BODY.y + FORGE_BODY.d);
    }
  });
});

describe("the Forge's bays", () => {
  test("for any number of tools the bays sit side by side along the front wall", () => {
    for (let count = 1; count <= 8; count++) {
      const bays = Array.from({ length: count }, (_, i) => forgeBay(i, count));
      expect(bays[0]!.y0).toBeGreaterThanOrEqual(FORGE_BODY.y);
      expect(bays[count - 1]!.y1).toBeLessThanOrEqual(FORGE_BODY.y + FORGE_BODY.d);
      for (let i = 1; i < count; i++) expect(bays[i]!.y0).toBeCloseTo(bays[i - 1]!.y1);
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
  const frontWall = (bay: { y0: number; y1: number }) => iso(front, mid(bay), 10);

  test("every tool's stretch of the wall opens the Forge, never that station", () => {
    TOOLS.forEach((_, i) => {
      const [x, y] = frontWall(forgeBay(i, TOOLS.length));
      expect(pick(x, y, { buildings: hits })).toEqual({ kind: "forge" });
    });
  });

  test("the yard in front of the building reaches nothing", () => {
    const [x, y] = iso(FORGE_YARD.x1 - 0.5, 0);
    expect(pick(x, y, { buildings: hits })).toBeUndefined();
  });

  test("an open Forge keeps every bay clickable", () => {
    const open = forgeHits(TOOLS, 1);
    TOOLS.forEach((_, i) => {
      const [x, y] = iso(front - 0.5, mid(forgeBay(i, TOOLS.length)), 4);
      expect(pick(x, y, { buildings: open })).toEqual({ kind: "forge" });
    });
  });
});

describe("the people of the Forge", () => {
  const village: Village = {
    workshops: TOOLS,
    outskirts: { x: -20, y: 20 },
    world: 1,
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
      expect(spot.x).toBeGreaterThan(front);
      expect(spot.x).toBeLessThan(FORGE_YARD.x1);
      expect(spot.y).toBeGreaterThan(FORGE_YARD.y0);
      expect(spot.y).toBeLessThan(FORGE_YARD.y1);
    }
  });

  test("each stands before their own tool's bay", () => {
    const spots = apprenticeSpots(village);
    TOOLS.forEach((w, i) => {
      const bay = forgeBay(i, TOOLS.length);
      const spot = spots.get(`${w.project}-0`)!;
      expect(spot.y).toBeGreaterThan(bay.y0 - 0.5);
      expect(spot.y).toBeLessThan(bay.y1);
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

describe("a slot book written while the Forge stood north-east", () => {
  const forge = ["buril", "crisol", "tenaza", "yunque"];
  const scatter = ["agentic-workspace", "aldea", "diez-seguros", "legal-liquidations", "pehuapack", "reservee", "rudy", "teflmissf"];
  const book: SlotBook = Object.fromEntries([
    ...forge.map((project, index) => [project, { zone: "forge", index }] as const),
    ...scatter.map((project, index) => [project, { zone: "scatter", index }] as const),
  ]);
  const village = buildVillage(
    { sessions: [...forge, ...scatter].map((project) => ({ id: project, project })) },
    { ...NO_SOURCES, sheet: new Map(forge.map((p) => [p, { forge: true }])), slots: book, commits: Object.fromEntries(scatter.map((p) => [p, 5000])) },
  );
  const yard = FORGE_YARD;
  const clear = (w: Workshop) => {
    const f = footprintOf({ ...w, tier: "hall" });
    return f.x + f.w < yard.x0 || f.x > yard.x1 || f.y + f.d < yard.y0 || f.y > yard.y1;
  };

  test("still loads, every project in the slot it was given", () => {
    expect(village.workshops).toHaveLength(12);
    for (const w of village.workshops) expect(w.plot).toEqual(slotPlot(book[w.project]!));
  });

  test("puts no workshop under the moved Forge or its yard", () => {
    for (const w of village.workshops) if (!w.inForge) expect({ project: w.project, clear: clear(w) }).toEqual({ project: w.project, clear: true });
    for (let i = 0; i < 80; i++) expect({ i, clear: clear({ ...village.workshops[0]!, inForge: false, plot: scatterPlot(i) }) }).toEqual({ i, clear: true });
  });
});

describe("furnishing the Forge", () => {
  test("each tool works at its own instrument, and any other tool at the anvil", () => {
    expect(TOOLS.map((w) => instrumentOf(w))).toEqual(["anvil", "vise", "crucible", "engraver", "anvil"]);
  });

  test("the lean-to stands in the yard, clear of the door and of every bay's apprentices", () => {
    for (let count = 1; count <= 6; count++) {
      const at = leanToAt(count);
      expect(at.x).toBeGreaterThan(front + 1);
      expect(at.x + 0.7).toBeLessThan(FORGE_YARD.x1);
      expect(Math.abs(at.y - FORGE_DOOR.y)).toBeGreaterThan(2.5);
      for (let i = 0; i < count; i++) {
        for (const person of [0, 1]) expect(Math.abs(forgeStandingSpot(i, count, person).y - at.y)).toBeGreaterThan(0.55);
      }
    }
  });

  test("the hearth is the building's own, at the nave's centre facing the door", () => {
    expect(HEARTH.y).toBeCloseTo(FORGE_DOOR.y);
    expect(HEARTH.x).toBeGreaterThan(FORGE_BODY.x + FORGE_BODY.w / 2);
    expect(HEARTH.x + 0.65).toBeLessThan(front);
  });

  test("four tools keep the prototype's lean-to spot", () => {
    expect(leanToAt(4)).toEqual({ x: front + 1.35, y: FORGE_BODY.y + 2.6 });
  });
});

describe("the Forge plaque", () => {
  const painted = () => {
    const texts: { text: string; x: number }[] = [];
    const rects: { x: number; w: number }[] = [];
    let dx = 0;
    const stack: number[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get(target, key) {
        if (key === "measureText") return (text: string) => ({ width: text.length * 6 });
        if (key === "save") return () => stack.push(dx);
        if (key === "restore") return () => (dx = stack.pop() ?? dx);
        if (key === "translate") return (x: number) => (dx += x);
        if (key === "fillText") return (text: string, x: number) => texts.push({ text, x: x + dx });
        if (key === "roundRect") return (x: number, _y: number, w: number) => rects.push({ x: x + dx, w });
        if (key === "createLinearGradient") return () => ({ addColorStop() {} });
        if (typeof key === "string" && key in target) return target[key];
        return () => {};
      },
      set(target, key, value) {
        target[key as string] = value;
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    return { ctx, texts, rects };
  };
  const marks: Badge[][] = [[{ text: "2", tone: "waiting" }], [], [{ text: "PR ✓", tone: "ready" }, { text: "PR ✕", tone: "fail" }], []];
  const stations: Station[] = TOOLS.slice(0, 4).map((workshop, i) => ({ workshop, badges: marks[i]! }));
  const anchor = [400, 300] as const;

  test("each station's pill carries that station's marks, inside the box that opens it", () => {
    const { ctx, texts, rects } = painted();
    drawPlaque(ctx, stations, "The Forge", [anchor[0], anchor[1]]);
    const pills = plaquePills(ctx, stations, "The Forge", [anchor[0], anchor[1]]);
    expect(pills.map((p) => p.workshop.project)).toEqual(stations.map((s) => s.workshop.project));
    stations.forEach((station, i) => {
      const { box } = pills[i]!;
      const inside = (x: number, w: number) => x >= box.left && x + w <= box.left + box.width;
      const name = texts.find((t) => t.text === station.workshop.name)!;
      expect(inside(name.x, name.text.length * 6)).toBe(true);
      for (const badge of station.badges) {
        const text = texts.find((t) => t.text === badge.text)!;
        expect(text.x).toBeGreaterThan(name.x);
        expect(inside(text.x, badge.text.length * 6)).toBe(true);
        expect(rects.some((r) => inside(r.x, r.w) && r.x <= text.x && text.x < r.x + r.w)).toBe(true);
      }
    });
  });

  test("the pills never overlap one another, and all of them sit on the board", () => {
    const { ctx } = painted();
    const pills = plaquePills(ctx, stations, "The Forge", [anchor[0], anchor[1]]).map((p) => p.box);
    const board = plaqueBox(ctx, stations, "The Forge", [anchor[0], anchor[1]]);
    for (let i = 1; i < pills.length; i++) expect(pills[i]!.left).toBeGreaterThanOrEqual(pills[i - 1]!.left + pills[i - 1]!.width);
    for (const pill of pills) {
      expect(pill.left).toBeGreaterThanOrEqual(board.left);
      expect(pill.left + pill.width).toBeLessThanOrEqual(board.left + board.width);
    }
  });

  test("a station with marks gets a wider pill than the same station calm", () => {
    const { ctx } = painted();
    const calm = plaquePills(ctx, stations.map((s) => ({ ...s, badges: [] })), "The Forge", [anchor[0], anchor[1]]);
    const marked = plaquePills(ctx, stations, "The Forge", [anchor[0], anchor[1]]);
    expect(marked[0]!.box.width).toBeGreaterThan(calm[0]!.box.width);
    expect(marked[1]!.box.width).toBeCloseTo(calm[1]!.box.width);
  });
});
