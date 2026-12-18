import { describe, expect, test } from "bun:test";
import { parseBoard } from "./board";
import { board } from "./fixtures";
import { extraSite, pocketsFor } from "./pockets";
import { bandRadius, FORGE_BOX, MIN_SEPARATION, outskirtsAt, PLOT_BOX, scatterPlots } from "./scatter";
import { parseSheet } from "./sheet";
import {
  assignSlots,
  buildVillage,
  forgePlot,
  NO_SOURCES,
  projectName,
  scatterPlot,
  slotPlot,
  ticketsHeld,
  tierFor,
  waitingSpawns,
  type Sources,
  type Spawn,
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

  test("no two of 60 plots overlap, none sits on the Square, and the Forge's bays clear every scatter plot", () => {
    const book = assignSlots({}, wanted(names, names.slice(0, 5)));
    const slots = names.map((n) => book[n]!);
    for (const [i, a] of slots.entries()) {
      expect(Math.hypot(slotPlot(a).x, slotPlot(a).y)).toBeGreaterThan(6);
      for (const b of slots.slice(i + 1)) {
        // Bays share one building, so they overlap each other by design.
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

  test("plots are the same on every call, and a band never changes when the world grows past it", () => {
    const first = Array.from({ length: 60 }, (_, i) => scatterPlot(i));
    expect(Array.from({ length: 60 }, (_, i) => scatterPlot(i))).toEqual(first);
    expect(scatterPlots(2)).toEqual(scatterPlots(2));
    for (let band = 0; band < 4; band++) expect(scatterPlots(band).length).toBeGreaterThan(0);
  });

  test("plots are scattered rather than ringed: at the same radius they do not line up on one circle", () => {
    const radii = Array.from({ length: 40 }, (_, i) => Math.round(Math.hypot(scatterPlot(i).x, scatterPlot(i).y) * 2) / 2);
    expect(new Set(radii).size).toBeGreaterThan(15);
  });

  test("no two plots are closer than the minimum separation, however many bands are in use", () => {
    const all = [0, 1, 2, 3, 4, 5].flatMap((band) => scatterPlots(band));
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(MIN_SEPARATION);
  });

  test("the Square stays clear at the centre", () => {
    for (const plot of [0, 1, 2, 3, 4, 5].flatMap((band) => scatterPlots(band))) expect(Math.hypot(plot.x, plot.y)).toBeGreaterThan(6);
  });

  test("a plot's reserved box never reaches the Forge's", () => {
    for (const plot of [0, 1, 2, 3, 4, 5].flatMap((band) => scatterPlots(band))) {
      const hit = plot.x + PLOT_BOX.x > FORGE_BOX.x0 && plot.x - PLOT_BOX.x < FORGE_BOX.x1 && plot.y + PLOT_BOX.y > FORGE_BOX.y0 && plot.y - PLOT_BOX.y < FORGE_BOX.y1;
      expect(hit).toBe(false);
    }
  });

  test("two projects with the same arrival order but different names do not fill the same plots", () => {
    const a = assignSlots({}, wanted(["alpha", "beta", "gamma", "delta"]));
    const b = assignSlots({}, wanted(["omega", "sigma", "kappa", "theta"]));
    expect(Object.values(a)).not.toEqual(Object.values(b));
  });

  test("harness tools take Forge slots, and overflow spills into the scatter", () => {
    const tools = Array.from({ length: 10 }, (_, i) => `tool-${i}`);
    const book = assignSlots({}, wanted(tools, tools));
    expect(tools.filter((t) => book[t]!.zone === "forge")).toHaveLength(8);
    expect(slotPlot(book["tool-0"]!)).toEqual(forgePlot(0));
  });

  test("scatter plots keep clear of the Forge yard", () => {
    for (let i = 0; i < 60; i++) {
      for (let f = 0; f < 8; f++) expect(overlap(scatterPlot(i), forgePlot(f))).toBe(false);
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

  test("a harness tool sits in the Forge; the others in the scatter", () => {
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

  test("an apprentice carries the tmux pane its session runs in, and a subagent its parent's", () => {
    const tmux = { pane: "%7", socket: "/private/tmp/tmux-501/default" };
    const parsed = parseBoard({
      sessions: [
        { id: "lead", project: "/w", tmux },
        { id: "sub", parentId: "lead", project: "/w", role: "subagente", tmux },
        { id: "plain", project: "/w" },
      ],
    })!;
    const panes = Object.fromEntries(buildVillage(parsed).apprentices.map((a) => [a.id, a.tmux]));
    expect(panes).toEqual({ lead: tmux, sub: tmux, plain: undefined });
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

  test("the Outskirts lie beyond every band in use", () => {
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
  const village = (sessions: ReturnType<typeof session>[], spawns: Spawn[] = [spawn]) =>
    buildVillage({ sessions }, sources(sheet, { spawns, outside: new Set() }));

  test("waits at the workshop it was started from, not at the default project's, until its label arrives", () => {
    const waiting = village([session("new", ROOT)]);
    expect(waiting.apprentices.find((a) => a.id === "new")).toMatchObject({ place: "workshop", project: "reservee", trained: true });
    expect(waiting.workshops.map((w) => w.project)).toEqual(["reservee"]);
  });

  test("waits in the Town Square when the windows waiting in its directory belong to different workshops", () => {
    const sheet2 = `${sheet}\n[tenaza]\n`;
    const two = [spawn, { dir: ROOT, project: "tenaza", before: ["old"] }];
    const waiting = buildVillage({ sessions: [session("new", ROOT)] }, sources(sheet2, { spawns: two, outside: new Set() }));
    expect(waiting.apprentices.find((a) => a.id === "new")).toMatchObject({ place: "square", project: ROOT });
  });

  test("stays at its workshop once the label arrives", () => {
    const labelled = village([session("old", ROOT), session("new", "reservee", "res/4")]);
    expect(labelled.apprentices.find((a) => a.id === "new")).toMatchObject({ place: "workshop", project: "reservee", trained: true });
    expect(labelled.apprentices.find((a) => a.id === "old")?.trained).toBeUndefined();
    expect(labelled.workshops.map((w) => w.project).sort()).toEqual([ROOT, "reservee"].sort());
  });

  test("a free agent's window claims the session that labels its project alone, never one with a ticket", () => {
    const free = { dir: ROOT, project: "reservee", before: ["old"] };
    const freeVillage = (sessions: ReturnType<typeof session>[]) => village(sessions, [free]);
    expect(freeVillage([session("old", ROOT), session("new", ROOT)]).apprentices.find((a) => a.id === "new")).toMatchObject({ place: "workshop", project: "reservee" });
    const labelled = freeVillage([session("old", ROOT), session("new", "reservee")]);
    expect(labelled.apprentices.find((a) => a.id === "new")).toMatchObject({ place: "workshop", ticket: undefined, trained: true });
    expect(waitingSpawns([session("t", "reservee", "res/9")], [free])).toEqual([free]);
  });

  test("two free trainings in a row each claim their own session", () => {
    const first = { dir: ROOT, project: "reservee", before: ["old"] };
    const second = { dir: ROOT, project: "reservee", before: ["old"] };
    expect(waitingSpawns([session("old", ROOT), session("a", "reservee")], [first, second])).toEqual([second]);
    const both = village([session("old", ROOT), session("a", "reservee"), session("b", ROOT)], [first, second]);
    expect(both.apprentices.filter((a) => a.trained).map((a) => a.id)).toEqual(["a", "b"]);
  });

  test("a ticket is held by a live session that carries it and by a window still waiting for its session", () => {
    const waiting = { dir: ROOT, project: "reservee", ticket: "res/5", before: [] };
    const live = [session("x", "reservee", "res/4"), session("y", "reservee")];
    expect([...ticketsHeld(live, [waiting])].sort()).toEqual(["res/4", "res/5"]);
    expect([...ticketsHeld([...live, session("z", "reservee", "res/5")], [waiting])].sort()).toEqual(["res/4", "res/5"]);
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
    expect(one.apprentices.find((a) => a.id === "y")).toMatchObject({ place: "workshop", project: "reservee", trained: true });
    expect(one.apprentices.find((a) => a.id === "x")?.place).toBe("workshop");
  });
});

describe("sites", () => {
  const named = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `[${prefix}-${String(i).padStart(2, "0")}]\n`).join("\n");
  const villageOf = (sheetText: string) => buildVillage(parseBoard({ sessions: [] })!, sources(sheetText));

  test("depend on the size of the world alone, never on who has a plot", () => {
    const a = villageOf(named("alpha", 12));
    const b = villageOf(named("beta", 14));
    expect(a.world).toBe(b.world);
    expect(pocketsFor(a.world)).toEqual(pocketsFor(b.world));
  });

  test("quarries, lakes and the forest lie beyond the houses; only groves sit among them", () => {
    for (let world = 1; world <= 5; world++) {
      const outer = bandRadius(world);
      for (const site of pocketsFor(world)) {
        if (site.kind === "grove") continue;
        expect(Math.hypot(site.at.x, site.at.y)).toBeGreaterThanOrEqual(outer + 5);
      }
      expect(pocketsFor(world).filter((s) => s.kind === "grove").length).toBeGreaterThan(0);
    }
  });

  test("groves stay a few, so readers spill out to the forest: at most one per band beside the Forge's two", () => {
    for (let world = 1; world <= 5; world++) {
      const groves = pocketsFor(world).filter((s) => s.kind === "grove");
      expect(groves.length).toBeLessThanOrEqual(world + 2);
      expect(groves.length).toBeGreaterThan(2);
      const forest = pocketsFor(world).filter((s) => s.kind === "forest");
      expect(forest.reduce((n, s) => n + s.spots, 0)).toBeGreaterThan(groves.reduce((n, s) => n + s.spots, 0) / 2);
    }
  });

  test("every kind of site is there, each with a fixed number of work spots", () => {
    for (let world = 1; world <= 5; world++) {
      const sites = pocketsFor(world);
      for (const kind of ["grove", "forest", "quarry", "lake", "gold", "hunting"] as const) expect(sites.some((s) => s.kind === kind)).toBe(true);
      for (const s of sites) expect(s.spots).toBe(s.kind === "grove" ? 2 : s.kind === "forest" || s.kind === "gold" || s.kind === "hunting" ? 4 : 6);
    }
  });

  test("no site sits on the avenue, the Outskirts camp, the Forge or a plot any project could hold", () => {
    for (let world = 1; world <= 5; world++) {
      const camp = outskirtsAt(world);
      for (const site of pocketsFor(world)) {
        const { x, y } = site.at;
        if (site.kind !== "grove") {
          expect(x > 0 && Math.abs(x - y) / Math.SQRT2 < 4.5).toBe(false);
          expect(Math.hypot(x - camp.x, y - camp.y)).toBeGreaterThan(9);
          expect(x > FORGE_BOX.x0 - 3 && x < FORGE_BOX.x1 + 3 && y > FORGE_BOX.y0 - 3 && y < FORGE_BOX.y1 + 3).toBe(false);
        }
        for (let band = 0; band <= (site.kind === "grove" ? world + 1 : world - 1); band++) for (const plot of scatterPlots(band)) expect(Math.abs(x - plot.x) < 2.4 && Math.abs(y - plot.y) < 2).toBe(false);
      }
    }
  });

  test("no two sites crowd each other", () => {
    for (let world = 1; world <= 5; world++) {
      const big = pocketsFor(world).filter((s) => s.kind !== "grove");
      for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++) expect(Math.hypot(big[i]!.at.x - big[j]!.at.x, big[i]!.at.y - big[j]!.at.y)).toBeGreaterThan(6.5);
    }
  });

  test("a new site opens further out than every other, at the same place each time", () => {
    for (let world = 1; world <= 5; world++) {
      const farthest = Math.max(...pocketsFor(world).map((s) => Math.hypot(s.at.x, s.at.y)));
      const extras = (["forest", "quarry", "lake", "gold", "hunting"] as const).flatMap((kind) => [0, 1, 2].map((k) => extraSite(kind, k, world)));
      expect(extras).toEqual((["forest", "quarry", "lake", "gold", "hunting"] as const).flatMap((kind) => [0, 1, 2].map((k) => extraSite(kind, k, world))));
      for (const e of extras) {
        expect(Math.hypot(e.at.x, e.at.y)).toBeGreaterThan(farthest + 3);
        expect(e.at.x > 0 && Math.abs(e.at.x - e.at.y) / Math.SQRT2 < 4.5).toBe(false);
      }
      for (let i = 0; i < extras.length; i++) for (let j = i + 1; j < extras.length; j++) expect(Math.hypot(extras[i]!.at.x - extras[j]!.at.x, extras[i]!.at.y - extras[j]!.at.y)).toBeGreaterThan(6.5);
    }
  });

  test("the Outskirts camp stands where the model's sites expect it", () => {
    const v = villageOf(named("p", 20));
    expect(v.outskirts).toEqual(outskirtsAt(v.world));
  });
});

describe("what an agent shows beside its name", () => {
  const agent = (session: Record<string, unknown>) =>
    buildVillage(parseBoard({ sessions: [{ id: "a", project: "/w/p", ...session }] })!).apprentices[0]!;

  test("the start time comes through", () => {
    expect(agent({ startedAt: "2026-01-05T14:02:00Z" }).startedAt).toBe("2026-01-05T14:02:00Z");
  });

  test("of two waits, the one that began first counts", () => {
    const waiting = agent({ turnWait: { since: "2026-01-05T10:10:00Z" }, nativeWait: { since: "2026-01-05T10:05:00Z" } });
    expect(waiting.waitingSince).toBe("2026-01-05T10:05:00Z");
    expect(agent({}).waitingSince).toBeUndefined();
  });

  test("the last shell command wins over the tool's name, but only while it is that tool's", () => {
    const lastTool = { name: "Bash", ts: "2026-01-05T10:00:00Z" };
    expect(agent({ lastTool, lastSignal: { kind: "shell", tool: "Bash", command: "bun test" } }).doing).toBe("bun test");
    expect(agent({ lastTool: { name: "Read", ts: lastTool.ts }, lastSignal: { kind: "shell", tool: "Bash", command: "bun test" } }).doing).toBe("Read");
    expect(agent({}).doing).toBeUndefined();
  });
});
