import { describe, expect, test } from "bun:test";
import { activityOf } from "./activity";
import { parseBoard } from "./board";
import { assignWork, type Worker } from "./gathering";
import { doorOf, extraSite, FORGE_DOOR, kindOfSite, MARKET_SPOTS, marketById, marketOf, marketsFor, marketSpot, pocketById, pocketsFor } from "./pockets";
import { scatterPlots } from "./scatter";
import { parseSheet } from "./sheet";
import { stateOf } from "./states";
import { buildVillage, NO_SOURCES, rememberGathering, type Sources } from "./village";

const tool = (name: string) => ({ name, ts: "2026-12-14T10:00:00.000Z" });

describe("activity mapping", () => {
  test.each([
    ["Read", undefined, "read"],
    ["Grep", undefined, "read"],
    ["Glob", undefined, "read"],
    ["WebFetch", undefined, "web"],
    ["WebSearch", undefined, "web"],
    ["Edit", undefined, "edit"],
    ["Write", undefined, "edit"],
    ["NotebookEdit", undefined, "edit"],
    ["Bash", "git status", "git"],
    ["Bash", "gh pr view 3", "git"],
    ["Bash", "git", "git"],
    ["Bash", "bun test", "run"],
    ["Bash", "gitk --all", "run"],
    ["Bash", "cd x && git log", "run"],
    ["Bash", undefined, "run"],
  ])("%s %s is %s", (name, command, expected) => {
    expect(activityOf(name, command)).toBe(expected as never);
  });

  test.each(["Agent", "Task", "Workflow", "SendMessage", "mcp__linear__get_issue", "mcp__plugin_playwright_playwright__browser_click"])("%s, work handed outside and waited on, is hunt", (name) => {
    expect(activityOf(name)).toBe("hunt");
  });

  test.each(["ScheduleWakeup", "EnterWorktree", "CronCreate", "ListAgents", "TodoWrite", "Skill", "TaskCreate", "browser_navigate", "SomeFutureTool"])("%s, a tool no table names, has no activity", (name) => {
    expect(activityOf(name)).toBeUndefined();
  });
});

function village(sessions: object[], rest: Partial<Sources> = {}) {
  const board = parseBoard({ sessions, policy: { stallMinutes: 30, contextThresholdTokens: 200000 } })!;
  return buildVillage(board, { ...NO_SOURCES, ...rest });
}

describe("apprentice activity from a board payload", () => {
  test("reads the last tool and the Bash command from the board", () => {
    const v = village([
      { id: "a", project: "p", lastTool: tool("Read") },
      { id: "b", project: "p", lastTool: tool("Bash"), lastSignal: { kind: "shell", tool: "Bash", command: "git push" } },
      { id: "c", project: "p", lastTool: tool("Bash"), lastSignal: { kind: "shell", tool: "Bash", command: "bun test" } },
      { id: "d", project: "p", lastTool: tool("WebSearch") },
      { id: "e", project: "p", lastTool: tool("Write") },
      { id: "f", project: "p" },
    ]);
    const by = Object.fromEntries(v.apprentices.map((a) => [a.id, a.activity]));
    expect(by).toEqual({ a: "read", b: "git", c: "run", d: "web", e: "edit", f: undefined });
  });

  test("a command of an earlier Bash call is not read as the current tool's", () => {
    const v = village([{ id: "a", project: "p", lastTool: tool("Read"), lastSignal: { kind: "shell", tool: "Bash", command: "git push" } }]);
    expect(v.apprentices[0]!.activity).toBe("read");
  });

  test("a tool outside the table keeps the previous activity", () => {
    const first = village([{ id: "a", project: "p", lastTool: tool("Edit") }]);
    const second = village([{ id: "a", project: "p", lastTool: tool("TodoWrite") }], rememberGathering(first));
    expect(second.apprentices[0]!.activity).toBe("edit");
    expect(second.apprentices[0]!.work?.site).toBe("scaffold:p");
  });

  test("Tenaza's state wins over the tool", () => {
    const v = village([
      { id: "w", project: "p", lastTool: tool("Read"), turnWait: { since: "2026-12-14T10:00:00.000Z" }, lastEventTs: "2026-12-14T10:00:00.000Z" },
      { id: "s", project: "p", lastTool: tool("Read"), lastEventTs: "2026-12-14T08:00:00.000Z" },
      { id: "k", project: "p", lastTool: tool("Read"), lastEventTs: "2026-12-14T10:00:00.000Z" },
    ]);
    const now = new Date("2026-12-14T10:05:00.000Z");
    const states = Object.fromEntries(v.apprentices.map((a) => [a.id, stateOf(a, v, now)]));
    expect(states).toEqual({ w: "waiting", s: "stalled", k: "working" });
    expect(v.apprentices.every((a) => a.activity === "read")).toBe(true);
  });

  test("each activity gets its site: a grove or the forest, a quarry, a lake, a gold mine, a hunting ground, the scaffold", () => {
    const v = village([
      { id: "a", project: "p", lastTool: tool("Read") },
      { id: "b", project: "p", lastTool: tool("Bash"), lastSignal: { kind: "shell", tool: "Bash", command: "bun test" } },
      { id: "c", project: "p", lastTool: tool("WebFetch") },
      { id: "d", project: "p", lastTool: tool("Bash"), lastSignal: { kind: "shell", tool: "Bash", command: "gh pr list" } },
      { id: "e", project: "p", lastTool: tool("Edit") },
      { id: "f", project: "p", lastTool: tool("Agent") },
    ]);
    const kind = (id: string) => {
      const site = v.apprentices.find((a) => a.id === id)!.work!.site;
      return site.startsWith("scaffold") ? site : pocketById(site, v.world)?.kind ?? site;
    };
    expect(["grove", "forest"]).toContain(kind("a"));
    expect(["b", "c", "d", "e", "f"].map(kind)).toEqual(["quarry", "lake", "gold", "scaffold:p", "hunting"]);
    expect(v.apprentices.find((a) => a.id === "d")!.work!.at).toBeDefined();
    expect(v.apprentices.find((a) => a.id === "e")!.work!.at).toBeUndefined();
  });

  test("an Outskirts agent works the site of its trade nearest the camp, and never builds", () => {
    const v = village(
      [
        { id: "a", project: "(sin proyecto)", lastTool: tool("Bash"), lastSignal: { kind: "shell", tool: "Bash", command: "bun test" } },
        { id: "b", project: "(sin proyecto)", lastTool: tool("Edit") },
      ],
      { outside: new Set(["(sin proyecto)"]) },
    );
    const [a, b] = v.apprentices;
    expect(a!.place).toBe("outskirts");
    const quarries = pocketsFor(v.world).filter((p) => p.kind === "quarry");
    const away = (p: { x: number; y: number }) => Math.hypot(p.x - v.outskirts.x, p.y - v.outskirts.y);
    expect(away(pocketById(a!.work!.site, v.world)!.at)).toBe(Math.min(...quarries.map((q) => away(q.at))));
    expect(b!.work).toBeUndefined();
  });
});

describe("work spots", () => {
  const door = doorOf(scatterPlots(1)[0]!);
  const readers = (n: number): Worker[] => Array.from({ length: n }, (_, i) => ({ id: `r${String(i).padStart(2, "0")}`, project: `p${i}`, activity: "read" as const, door }));
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  test("every work spot holds one apprentice: a full site sends the next to another", () => {
    const work = assignWork(readers(40), {}, 3);
    const places = [...work.values()].map((w) => `${w.site}#${w.n}`);
    expect(new Set(places).size).toBe(40);
    const perSite = new Map<string, number>();
    for (const w of work.values()) perSite.set(w.site, (perSite.get(w.site) ?? 0) + 1);
    expect([...perSite].every(([site, count]) => count <= pocketById(site, 3)!.spots)).toBe(true);
    expect(perSite.size).toBeGreaterThan(1);
  });

  test("people at one site keep their separation", () => {
    const work = assignWork(readers(30), {}, 3);
    const bySite = new Map<string, { x: number; y: number }[]>();
    for (const w of work.values()) bySite.set(w.site, [...(bySite.get(w.site) ?? []), w.at!]);
    for (const spots of bySite.values()) {
      for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) expect(dist(spots[i]!, spots[j]!)).toBeGreaterThan(0.7);
    }
  });

  test("when every site of the trade is full a new one opens further out", () => {
    const work = assignWork(readers(200), {}, 2);
    expect([...work.values()].some((w) => w.site === "extra.forest.0")).toBe(true);
    expect([...work.values()].some((w) => w.site.startsWith("extra.") && !w.site.startsWith("extra.forest."))).toBe(false);
  });

  test("a worker whose tool did not change keeps its spot when others come and go", () => {
    const first = assignWork(readers(10), {}, 3);
    const book = Object.fromEntries([...first].map(([id, w]) => [id, { site: w.site, n: w.n }]));
    const again = assignWork(readers(10).slice(3), book, 3);
    for (const [id, w] of again) expect({ site: w.site, n: w.n }).toEqual(book[id]!);
    expect(assignWork([{ id: "z", project: "p", activity: "read", door }, ...readers(10)], book, 3).get("r04")).toEqual(first.get("r04")!);
  });

  test("an apprentice sent to a new site returns to a nearer one once it has room", () => {
    const [worker] = readers(1);
    const next = assignWork([worker!], { r00: { site: "extra.forest.0", n: 3 } }, 3).get("r00")!;
    expect(next.site).not.toMatch(/^extra\./);
  });

  test("an apprentice that stays at a new site keeps its place there", () => {
    const crowd = readers(200);
    const full = assignWork(crowd, {}, 2);
    const book = Object.fromEntries([...full].map(([id, w]) => [id, { site: w.site, n: w.n }]));
    expect(assignWork(crowd, book, 2)).toEqual(full);
  });

  test("a changed activity moves the worker to a site that fits", () => {
    const first = assignWork(readers(1), {}, 3);
    const book = { r00: { site: first.get("r00")!.site, n: first.get("r00")!.n } };
    const next = assignWork([{ ...readers(1)[0]!, activity: "git" }], book, 3).get("r00")!;
    expect(pocketById(next.site, 3)?.kind).toBe("gold");
  });
});

describe("gold mines", () => {
  const door = doorOf(scatterPlots(1)[0]!);
  const traders = (n: number): Worker[] => Array.from({ length: n }, (_, i) => ({ id: `g${String(i).padStart(2, "0")}`, project: `p${i}`, activity: "git" as const, door }));
  const away = (site: string) => {
    const at = pocketById(site, 3)!.at;
    return Math.hypot(at.x - door.x, at.y - door.y);
  };

  test("every git worker mines gold: no one is sent to its scaffold or the Market, however many there are", () => {
    const work = assignWork(traders(60), {}, 3);
    for (const w of work.values()) expect(pocketById(w.site, 3)?.kind).toBe("gold");
  });

  test("the nearest mine fills first, and a new one opens further out once every mine is full", () => {
    const mines = pocketsFor(3).filter((p) => p.kind === "gold");
    const capacity = mines.reduce((sum, m) => sum + m.spots, 0);
    const first = assignWork(traders(1), {}, 3).get("g00")!;
    expect(first.site).toBe([...mines].sort((a, b) => away(a.id) - away(b.id))[0]!.id);
    const sites = new Set([...assignWork(traders(capacity + 1), {}, 3).values()].map((w) => w.site));
    expect([...sites].filter((s) => s.startsWith("extra.gold."))).toEqual(["extra.gold.0"]);
  });

  test("an old booking at the Market or a scaffold is given up for a mine", () => {
    const next = assignWork(traders(2), { g00: { site: "market", n: 1 }, g01: { site: "scaffold:p1", n: 0 } }, 3);
    for (const w of next.values()) expect(pocketById(w.site, 3)?.kind).toBe("gold");
  });

  test("extra mines open without moving any other extra", () => {
    expect(extraSite("gold", 0, 3).id).toBe("extra.gold.0");
    expect(pocketById("extra.gold.1", 3)).toEqual(extraSite("gold", 1, 3));
    expect(extraSite("lake", 1, 3).at).toEqual(pocketById("extra.lake.1", 3)!.at);
  });
});

describe("markets", () => {
  const door = doorOf(scatterPlots(1)[0]!);
  const traders = (n: number, world: number): Worker[] =>
    Array.from({ length: n }, (_, i) => ({ id: `g${String(i).padStart(3, "0")}`, project: `p${i}`, activity: "git" as const, door: doorOf(scatterPlots(i % world)[i % 3] ?? scatterPlots(0)[0]!) }));
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
  const nearest = (site: string, world: number) => [...marketsFor(world)].sort((a, b) => dist(a.at, pocketById(site, world)!.at) - dist(b.at, pocketById(site, world)!.at))[0]!;

  test("there is one Market per band in use, so their number grows with the village", () => {
    for (let world = 1; world <= 9; world++) expect(marketsFor(world)).toHaveLength(world);
    expect(marketsFor(1)[0]!.id).toBe("market.1");
  });

  test("a Market never moves as the village grows", () => {
    const small = marketsFor(3);
    expect(marketsFor(8).slice(0, 3)).toEqual(small);
    for (const m of small) expect(marketById(m.id)).toEqual(m);
    expect(marketOf(2)).toEqual(small[1]);
  });

  test("Markets stand off the Square and apart from each other", () => {
    const all = marketsFor(9);
    for (const m of all) expect(Math.max(Math.abs(m.at.x), Math.abs(m.at.y))).toBeGreaterThan(6);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(dist(all[i]!.at, all[j]!.at)).toBeGreaterThan(6);
  });

  test("hand-over spots stand in front of the stalls, apart from each other", () => {
    const m = marketOf(1)!;
    const spots = Array.from({ length: MARKET_SPOTS + 6 }, (_, n) => marketSpot(m, n));
    for (const s of spots) expect(s.y - m.at.y).toBeGreaterThan(1.2);
    for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) expect(dist(spots[i]!, spots[j]!)).toBeGreaterThan(0.5);
  });

  test("each gold carrier hands over at the Market nearest its mine", () => {
    for (const world of [1, 2, 5]) {
      for (const w of assignWork(traders(4, world), {}, world).values()) expect(w.drop?.market).toBe(nearest(w.site, world).id);
    }
  });

  test("no two carriers share a hand-over spot, and a full Market sends the next to the next-nearest", () => {
    const world = 3;
    const crowd = traders(20, 1).map((w) => ({ ...w, door }));
    const work = [...assignWork(crowd, {}, world).values()];
    const near = (w: (typeof work)[number]) => nearest(w.site, world).id;
    const inSpots = work.filter((w) => w.drop!.n < MARKET_SPOTS).map((w) => `${w.drop!.market}.${w.drop!.n}`);
    expect(new Set(inSpots).size).toBe(inSpots.length);
    const spilled = work.filter((w) => w.drop!.market !== near(w));
    expect(spilled.length).toBeGreaterThan(0);
    for (const w of spilled) expect(work.filter((o) => o.drop!.market === near(w) && o.drop!.n < MARKET_SPOTS)).toHaveLength(MARKET_SPOTS);
  });

  test("with every Market full the rest wait in an overflow row, still one to a spot", () => {
    const work = [...assignWork(traders(30, 1), {}, 1).values()];
    const at = work.map((w) => marketSpot(marketById(w.drop!.market)!, w.drop!.n));
    for (let i = 0; i < at.length; i++) for (let j = i + 1; j < at.length; j++) expect(dist(at[i]!, at[j]!)).toBeGreaterThan(0.5);
  });

  test("a carrier keeps its hand-over spot when others come and go", () => {
    const world = 3;
    const first = assignWork(traders(6, world), {}, world);
    const book = Object.fromEntries([...first].map(([id, w]) => [id, { site: w.site, n: w.n, drop: w.drop }]));
    const again = assignWork(traders(6, world).slice(2), book, world);
    for (const [id, w] of again) expect(w.drop).toEqual(first.get(id)!.drop);
  });

  test("only gold carriers are given a Market", () => {
    const reader: Worker = { id: "r", project: "p", activity: "read", door };
    expect(assignWork([reader], {}, 2).get("r")!.drop).toBeUndefined();
  });
});

describe("hunting grounds", () => {
  const door = doorOf(scatterPlots(1)[0]!);
  const hunters = (n: number): Worker[] => Array.from({ length: n }, (_, i) => ({ id: `h${String(i).padStart(2, "0")}`, project: `p${i}`, activity: "hunt" as const, door }));
  const away = (site: string) => {
    const at = pocketById(site, 3)!.at;
    return Math.hypot(at.x - door.x, at.y - door.y);
  };

  test("the nearest ground with a free spot fills first, and a new one opens further out once every ground is full", () => {
    const grounds = pocketsFor(3).filter((p) => p.kind === "hunting");
    const capacity = grounds.reduce((sum, g) => sum + g.spots, 0);
    expect(assignWork(hunters(1), {}, 3).get("h00")!.site).toBe([...grounds].sort((a, b) => away(a.id) - away(b.id))[0]!.id);
    const work = assignWork(hunters(capacity + 1), {}, 3);
    for (const w of work.values()) expect(pocketById(w.site, 3)?.kind).toBe("hunting");
    expect([...new Set([...work.values()].map((w) => w.site))].filter((s) => s.startsWith("extra."))).toEqual(["extra.hunting.0"]);
  });

  test("extra grounds open without moving any other extra", () => {
    expect(pocketById("extra.hunting.1", 3)).toEqual(extraSite("hunting", 1, 3));
    for (const kind of ["forest", "quarry", "lake", "gold"] as const) {
      for (const k of [0, 1, 2]) expect(Math.hypot(extraSite(kind, k, 3).at.x - extraSite("hunting", k, 3).at.x, extraSite(kind, k, 3).at.y - extraSite("hunting", k, 3).at.y)).toBeGreaterThan(6.5);
    }
  });
});

describe("sites of a trade", () => {
  const worker = (id: string, door: { x: number; y: number }, activity: "read" | "run" | "web" = "run"): Worker => ({ id, project: id, activity, door });
  const away = (site: string, door: { x: number; y: number }) => {
    const at = pocketById(site, 3)!.at;
    return Math.hypot(at.x - door.x, at.y - door.y);
  };

  test("an agent takes the nearest site of its trade, measuring from its door", () => {
    for (const door of [FORGE_DOOR, doorOf(scatterPlots(2)[5]!), { x: 30, y: -30 }]) {
      const site = assignWork([worker("a", door)], {}, 3).get("a")!.site;
      const quarries = pocketsFor(3).filter((p) => p.kind === "quarry");
      expect(away(site, door)).toBe(Math.min(...quarries.map((q) => away(q.id, door))));
    }
  });

  test("a full site sends the next agent to the nearest one with a free spot", () => {
    const door = doorOf(scatterPlots(1)[0]!);
    const crowd = Array.from({ length: 7 }, (_, i) => worker(`q${i}`, door));
    const work = assignWork(crowd, {}, 3);
    const first = work.get("q0")!.site;
    expect([...work.values()].filter((w) => w.site === first)).toHaveLength(pocketById(first, 3)!.spots);
    expect(work.get("q6")!.site).not.toBe(first);
    expect(work.get("q6")!.site).not.toMatch(/^extra\./);
  });

  test("new sites open in order, at the same place each time", () => {
    const door = doorOf(scatterPlots(1)[0]!);
    const fixed = pocketsFor(3).filter((p) => p.kind === "lake").reduce((n, p) => n + p.spots, 0);
    const crowd = Array.from({ length: fixed + 8 }, (_, i) => worker(`w${String(i).padStart(3, "0")}`, door, "web"));
    const work = assignWork(crowd, {}, 3);
    const extras = [...new Set([...work.values()].map((w) => w.site).filter((s) => s.startsWith("extra.")))].sort();
    expect(extras).toEqual(["extra.lake.0", "extra.lake.1"]);
    for (const w of work.values()) if (w.site.startsWith("extra.")) expect(w.at).toBeDefined();
    expect(assignWork(crowd, {}, 3)).toEqual(work);
    expect(extraSite("lake", 1, 3)).toEqual(pocketById("extra.lake.1", 3)!);
  });

  test("a kept spot past a site's capacity is given up", () => {
    const door = doorOf(scatterPlots(1)[0]!);
    const site = assignWork([worker("a", door)], {}, 3).get("a")!.site;
    const next = assignWork([worker("a", door)], { a: { site, n: 9 } }, 3).get("a")!;
    expect(next.n).toBeLessThan(pocketById(site, 3)!.spots);
  });
});

describe("the kind of a site, read from its id", () => {
  test("every fixed site's id names its kind", () => {
    for (const pocket of pocketsFor(12)) expect(kindOfSite(pocket.id)).toBe(pocket.kind);
  });

  test("an extra site's id names its kind", () => {
    for (const kind of ["forest", "quarry", "lake", "gold", "hunting"] as const) expect(kindOfSite(extraSite(kind, 3, 12).id)).toBe(kind);
  });

  test("a scaffold is no site", () => {
    expect(kindOfSite("scaffold:constructor")).toBeUndefined();
    expect(kindOfSite("scaffold:lake.north")).toBeUndefined();
  });
});
