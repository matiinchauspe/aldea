import { describe, expect, test } from "bun:test";
import { parseBoard } from "./board";
import { board } from "./fixtures";
import { parseSheet } from "./sheet";
import {
  assignSlots,
  buildVillage,
  forgePlot,
  NO_SOURCES,
  projectName,
  ringPlot,
  slotPlot,
  tierFor,
  type Sources,
} from "./village";

function sources(sheetText: string, rest: Partial<Sources> = {}): Sources {
  const parsed = parseSheet(sheetText);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return { ...NO_SOURCES, sheet: parsed.sheet, ...rest };
}

describe("buildVillage", () => {
  const village = buildVillage(board);

  test("makes one workshop per project with a live session", () => {
    expect(village.workshops.map((w) => w.project)).toEqual([
      "/Users/someone/work/reservee",
      "tenaza",
      "yunque",
    ]);
  });

  test("leaves out a project whose only sessions have ended", () => {
    expect(village.workshops.some((w) => w.project === "fragua")).toBe(false);
  });

  test("makes one apprentice per live session, none for an ended one", () => {
    expect(village.apprentices.map((a) => a.id).sort()).toEqual(
      ["s-path", "s-sub", "s-tenaza", "s-yunque-1", "s-yunque-2"].sort(),
    );
  });

  test("nameplate is TICKET · project, or the project alone without a ticket", () => {
    const plate = (id: string) => village.apprentices.find((a) => a.id === id)?.nameplate;
    expect(plate("s-yunque-1")).toBe("01 · yunque");
    expect(plate("s-yunque-2")).toBe("yunque");
    expect(plate("s-path")).toBe("RES-12 · reservee");
  });

  test("an apprentice belongs to the workshop of its project", () => {
    for (const apprentice of village.apprentices) {
      expect(village.workshops.some((w) => w.project === apprentice.project)).toBe(true);
    }
  });

  test("is deterministic: the same board gives the same village", () => {
    expect(buildVillage(structuredClone(board))).toEqual(village);
  });

  test("an empty board is an empty village", () => {
    const empty = buildVillage({ sessions: [] });
    expect(empty.workshops).toEqual([]);
    expect(empty.apprentices).toEqual([]);
  });
});

const footprint = (p: { x: number; y: number }) => ({ x0: p.x - 1.9, x1: p.x + 1.9, y0: p.y - 1.4, y1: p.y + 1.4 });
const overlap = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const [fa, fb] = [footprint(a), footprint(b)];
  return fa.x0 < fb.x1 && fb.x0 < fa.x1 && fa.y0 < fb.y1 && fb.y0 < fa.y1;
};

describe("plots", () => {
  const names = Array.from({ length: 60 }, (_, i) => `project-${String(i).padStart(2, "0")}`);
  const wanted = (list: string[], forge: string[] = []) => list.map((project) => ({ project, forge: forge.includes(project) }));

  test("no two of 60 plots overlap, none sits on the Square, and the Forge's bays clear every ring plot", () => {
    const book = assignSlots({}, wanted(names, names.slice(0, 5)));
    const slots = names.map((n) => book[n]!);
    for (const [i, a] of slots.entries()) {
      expect(Math.hypot(slotPlot(a).x, slotPlot(a).y)).toBeGreaterThan(6);
      for (const b of slots.slice(i + 1)) {
        // Forge bays share one building, so only a bay against a ring plot can collide.
        if (a.zone === "forge" && b.zone === "forge") continue;
        expect(overlap(slotPlot(a), slotPlot(b))).toBe(false);
      }
    }
  });

  test("the same inputs give the same positions, whatever order the projects arrive in", () => {
    const a = assignSlots({}, wanted(names));
    const b = assignSlots({}, wanted([...names].reverse()));
    expect(b).toEqual(a);
  });

  test("a new project never moves an existing one", () => {
    const before = assignSlots({}, wanted(names));
    const after = assignSlots(before, wanted([...names, "aaa-newcomer", "zzz-newcomer"]));
    for (const name of names) expect(after[name]).toEqual(before[name]);
    expect(after["aaa-newcomer"]).toBeDefined();
  });

  test("a ring opens only once the one before it is full", () => {
    const rings = names.map((_, i) => Math.round(Math.hypot(ringPlot(i).x, ringPlot(i).y)));
    expect(rings).toEqual([...rings].sort((a, b) => a - b));
    expect(new Set(rings).size).toBeGreaterThan(1);
  });

  test("harness tools take Forge slots, and overflow spills into the rings", () => {
    const tools = Array.from({ length: 10 }, (_, i) => `tool-${i}`);
    const book = assignSlots({}, wanted(tools, tools));
    expect(tools.filter((t) => book[t]!.zone === "forge")).toHaveLength(8);
    expect(slotPlot(book["tool-0"]!)).toEqual(forgePlot(0));
  });

  test("ring plots keep clear of the Forge yard", () => {
    for (let i = 0; i < 60; i++) {
      for (let f = 0; f < 8; f++) expect(overlap(ringPlot(i), forgePlot(f))).toBe(false);
    }
  });
});

describe("the sheet in the village", () => {
  const sheet = `
[yunque]
barrio = "herreria"
color = "#3a7bd5"
repo = "me/yunque"
tickets = "artifacts:aldea-v1"
edificio = "forge"

[reservee]
tickets = "linear:RES"
`;

  test("a harness tool sits in the Forge; the others in the rings", () => {
    const village = buildVillage(board, sources(sheet));
    const yunque = village.workshops.find((w) => w.project === "yunque")!;
    expect(yunque.inForge).toBe(true);
    expect(yunque.color).toBe("#3a7bd5");
    expect(yunque.building).toBe("forge");
    expect(village.workshops.find((w) => w.project === "tenaza")!.inForge).toBe(false);
  });

  test("a project missing from the sheet is a generic house with its apprentices", () => {
    const village = buildVillage(board, sources(sheet));
    const tenaza = village.workshops.find((w) => w.project === "tenaza")!;
    expect(tenaza.color).toBeUndefined();
    expect(village.apprentices.find((a) => a.id === "s-tenaza")?.project).toBe("tenaza");
  });

  test("an unlabelled session joins the sheet table named like its folder", () => {
    const village = buildVillage(board, sources(sheet));
    expect(village.workshops.map((w) => w.project)).not.toContain("/Users/someone/work/reservee");
    expect(village.apprentices.find((a) => a.id === "s-path")).toMatchObject({ project: "reservee", nameplate: "RES-12 · reservee" });
  });

  test("an apprentice keeps the directory its session runs in, whatever workshop it joined", () => {
    const village = buildVillage(board, sources(sheet));
    expect(village.apprentices.find((a) => a.id === "s-path")?.dir).toBe("/Users/someone/work/reservee");
  });

  test("a sheet project with no live session still has its workshop", () => {
    const village = buildVillage({ sessions: [] }, sources(sheet));
    expect(village.workshops.map((w) => w.project)).toEqual(["reservee", "yunque"]);
  });

  test("sessions outside any git repo stand in the Outskirts, owning no workshop", () => {
    const loose = { sessions: [{ id: "s-loose", project: "/Users/someone/Downloads" }, ...board.sessions] };
    const village = buildVillage(loose, sources("", { outside: new Set(["/Users/someone/Downloads"]) }));
    expect(village.apprentices.find((a) => a.id === "s-loose")?.place).toBe("outskirts");
    expect(village.workshops.some((w) => w.project === "/Users/someone/Downloads")).toBe(false);
  });

  test("the Outskirts lie beyond every ring in use", () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, project: `p${String(i).padStart(2, "0")}` }));
    const village = buildVillage({ sessions: many });
    const reach = Math.max(...village.workshops.map((w) => Math.hypot(w.plot.x, w.plot.y)));
    expect(Math.hypot(village.outskirts.x, village.outskirts.y)).toBeGreaterThan(reach + 6);
  });
});

describe("tiers", () => {
  test("cut at 200 and 1000 commits; no repo or count is a Cabin", () => {
    expect(tierFor(undefined)).toBe("cabin");
    expect(tierFor(0)).toBe("cabin");
    expect(tierFor(199)).toBe("cabin");
    expect(tierFor(200)).toBe("house");
    expect(tierFor(999)).toBe("house");
    expect(tierFor(1000)).toBe("hall");
  });

  test("the tier follows the repo's commit count in the village", () => {
    const sheet = '[yunque]\nrepo = "me/yunque"\n[tenaza]\n';
    const tier = (commits: Record<string, number>) =>
      Object.fromEntries(buildVillage(board, sources(sheet, { commits })).workshops.map((w) => [w.project, w.tier]));
    expect(tier({})).toMatchObject({ yunque: "cabin", tenaza: "cabin" });
    expect(tier({ "me/yunque": 1500 })).toMatchObject({ yunque: "hall", tenaza: "cabin" });
  });
});

describe("projectName", () => {
  test("reads a path as its folder and a label as itself", () => {
    expect(projectName("/Users/someone/work/reservee")).toBe("reservee");
    expect(projectName("tenaza")).toBe("tenaza");
  });
});

describe("parseBoard", () => {
  test("keeps well-formed sessions and drops malformed ones", () => {
    const parsed = parseBoard({ sessions: [{ id: "a", project: "p", ticket: "1" }, { id: 7 }, null] });
    expect(parsed).toEqual({
      sessions: [{ id: "a", project: "p", ticket: "1", parentId: undefined, role: undefined, endedAt: undefined }],
    });
  });

  test("rejects a frame with no sessions array", () => {
    expect(parseBoard({ v: 1 })).toBeUndefined();
    expect(parseBoard("x")).toBeUndefined();
  });
});

describe("an apprentice aldea started", () => {
  const ROOT = "/work/yunque-root";
  const spawn = { dir: ROOT, project: "reservee", ticket: "res/4", before: ["old"] };
  const session = (id: string, project: string, ticket?: string) => ({ id, project, ticket });
  const sheet = `[reservee]\ntickets = "artifacts:reservee"\n`;
  const village = (sessions: ReturnType<typeof session>[], spawns = [spawn]) =>
    buildVillage({ sessions }, sources(sheet, { spawns, outside: new Set() }));

  test("waits in the Town Square, not at the default project's workshop, until its label arrives", () => {
    const waiting = village([session("new", ROOT)]);
    expect(waiting.apprentices.find((a) => a.id === "new")).toMatchObject({ place: "square", project: ROOT });
    expect(waiting.workshops.map((w) => w.project)).toEqual(["reservee"]);
  });

  test("walks to its workshop once the label arrives", () => {
    const labelled = village([session("old", ROOT), session("new", "reservee", "res/4")]);
    expect(labelled.apprentices.find((a) => a.id === "new")).toMatchObject({ place: "workshop", project: "reservee" });
    expect(labelled.workshops.map((w) => w.project).sort()).toEqual([ROOT, "reservee"].sort());
  });

  test("a session that was already there before the window opened is not held", () => {
    const only = village([session("old", ROOT)]);
    expect(only.apprentices[0]).toMatchObject({ place: "workshop", project: ROOT });
    expect(only.workshops.map((w) => w.project)).toContain(ROOT);
  });

  test("more newcomers than windows means someone else's session is among them, so none is held", () => {
    const crowded = village([session("a", ROOT), session("b", ROOT)]);
    expect(crowded.apprentices.map((a) => a.place)).toEqual(["workshop", "workshop"]);
  });

  test("a window that has not produced a session yet shows nothing", () => {
    expect(village([]).apprentices).toEqual([]);
  });

  test("two windows for one ticket each wait for their own session", () => {
    const twice = [spawn, { ...spawn, before: ["old"] }];
    const one = village([session("old", ROOT), session("x", "reservee", "res/4"), session("y", ROOT)], twice);
    expect(one.apprentices.find((a) => a.id === "y")?.place).toBe("square");
    expect(one.apprentices.find((a) => a.id === "x")?.place).toBe("workshop");
  });
});
