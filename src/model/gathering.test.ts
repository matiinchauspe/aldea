import { describe, expect, test } from "bun:test";
import { activityOf } from "./activity";
import { parseBoard } from "./board";
import { assignWork, MARKET_SPOTS, type Worker } from "./gathering";
import { doorOf, MARKET, POCKET_SPOTS, pocketsFor, REACH } from "./pockets";
import { ringPlots } from "./rings";
import { parseSheet } from "./sheet";
import { stateOf } from "./states";
import { buildVillage, forgePlot, NO_SOURCES, rememberGathering, type Sources } from "./village";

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

  test("a tool the table does not name has no activity of its own", () => {
    expect(activityOf("TodoWrite")).toBeUndefined();
    expect(activityOf("mcp__linear__get_issue")).toBeUndefined();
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

  test("each activity gets its site: groves, outcrops and ponds in the pockets, the market, the scaffold", () => {
    const v = village([
      { id: "a", project: "p", lastTool: tool("Read") },
      { id: "b", project: "p", lastTool: tool("Bash"), lastSignal: { kind: "shell", tool: "Bash", command: "bun test" } },
      { id: "c", project: "p", lastTool: tool("WebFetch") },
      { id: "d", project: "p", lastTool: tool("Bash"), lastSignal: { kind: "shell", tool: "Bash", command: "gh pr list" } },
      { id: "e", project: "p", lastTool: tool("Edit") },
    ]);
    const kind = (id: string) => {
      const site = v.apprentices.find((a) => a.id === id)!.work!.site;
      return site.startsWith("scaffold") || site === "market" ? site : pocketsFor(v.rings).concat().find((p) => p.id === site)?.kind ?? site;
    };
    expect(["a", "b", "c", "d", "e"].map(kind)).toEqual(["grove", "outcrop", "pond", "market", "scaffold:p"]);
    expect(v.apprentices.find((a) => a.id === "d")!.work!.at).toBeDefined();
    expect(v.apprentices.find((a) => a.id === "e")!.work!.at).toBeUndefined();
  });

  test("an apprentice in the Town Square or the Outskirts has no work spot", () => {
    const v = village([{ id: "a", project: "(sin proyecto)", lastTool: tool("Read") }], { outside: new Set(["(sin proyecto)"]) });
    expect(v.apprentices[0]!.activity).toBe("read");
    expect(v.apprentices[0]!.work).toBeUndefined();
  });
});

describe("work spots", () => {
  const door = doorOf(ringPlots(1)[0]!);
  const readers = (n: number): Worker[] => Array.from({ length: n }, (_, i) => ({ id: `r${String(i).padStart(2, "0")}`, project: `p${i}`, activity: "read" as const, door }));
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

  test("every work spot holds one apprentice: a full pocket sends the next to another spot", () => {
    const work = assignWork(readers(40), {}, 3);
    const places = [...work.values()].map((w) => `${w.site}#${w.n}`);
    expect(new Set(places).size).toBe(40);
    const perSite = new Map<string, number>();
    for (const w of work.values()) perSite.set(w.site, (perSite.get(w.site) ?? 0) + 1);
    const pockets = [...perSite].filter(([site]) => !site.startsWith("edge."));
    expect(pockets.every(([, count]) => count <= POCKET_SPOTS)).toBe(true);
    expect(pockets.length).toBeGreaterThan(1);
  });

  test("people at one site keep their separation", () => {
    const work = assignWork(readers(30), {}, 3);
    const bySite = new Map<string, { x: number; y: number }[]>();
    for (const w of work.values()) bySite.set(w.site, [...(bySite.get(w.site) ?? []), w.at!]);
    for (const spots of bySite.values()) {
      for (let i = 0; i < spots.length; i++) for (let j = i + 1; j < spots.length; j++) expect(dist(spots[i]!, spots[j]!)).toBeGreaterThan(0.7);
    }
  });

  test("when every pocket in reach is full the overflow takes the rest", () => {
    const work = assignWork(readers(200), {}, 2);
    expect([...work.values()].some((w) => w.site === "edge.grove")).toBe(true);
  });

  test("a worker whose tool did not change keeps its spot when others come and go", () => {
    const first = assignWork(readers(10), {}, 3);
    const book = Object.fromEntries([...first].map(([id, w]) => [id, { site: w.site, n: w.n }]));
    const again = assignWork(readers(10).slice(3), book, 3);
    for (const [id, w] of again) expect({ site: w.site, n: w.n }).toEqual(book[id]!);
    expect(assignWork([{ id: "z", project: "p", activity: "read", door }, ...readers(10)], book, 3).get("r04")).toEqual(first.get("r04")!);
  });

  test("an apprentice sent to the overflow returns to a pocket once one has room", () => {
    const [worker] = readers(1);
    const next = assignWork([worker!], { r00: { site: "edge.grove", n: 3 } }, 3).get("r00")!;
    expect(next.site).not.toMatch(/^edge\./);
  });

  test("an apprentice that stays in the overflow keeps its place there", () => {
    const crowd = readers(200);
    const full = assignWork(crowd, {}, 2);
    const book = Object.fromEntries([...full].map(([id, w]) => [id, { site: w.site, n: w.n }]));
    expect(assignWork(crowd, book, 2)).toEqual(full);
  });

  test("a changed activity moves the worker to a site that fits", () => {
    const first = assignWork(readers(1), {}, 3);
    const book = { r00: { site: first.get("r00")!.site, n: first.get("r00")!.n } };
    const next = assignWork([{ ...readers(1)[0]!, activity: "git" }], book, 3).get("r00")!;
    expect(next.site).toBe("market");
    expect(dist(next.at!, MARKET)).toBeLessThan(3);
  });
});

describe("the market", () => {
  const door = doorOf(ringPlots(1)[0]!);
  const traders = (n: number): Worker[] => Array.from({ length: n }, (_, i) => ({ id: `g${String(i).padStart(2, "0")}`, project: `p${i}`, activity: "git" as const, door }));
  const bookOf = (work: Map<string, { site: string; n: number }>) => Object.fromEntries([...work].map(([id, w]) => [id, { site: w.site, n: w.n }]));

  test("holds at most its spots; the other git workers work at their own scaffold", () => {
    const work = assignWork(traders(24), {}, 3);
    const atMarket = [...work.values()].filter((w) => w.site === "market");
    expect(atMarket).toHaveLength(MARKET_SPOTS.length);
    expect(new Set(atMarket.map((w) => w.n)).size).toBe(MARKET_SPOTS.length);
    expect(work.get("g23")!.site).toBe("scaffold:p23");
    expect(work.get("g23")!.at).toBeUndefined();
  });

  test("a git worker sent to its scaffold takes a market spot back once one frees", () => {
    const crowd = traders(MARKET_SPOTS.length + 1);
    const book = bookOf(assignWork(crowd, {}, 3));
    const last = crowd.at(-1)!.id;
    expect(book[last]!.site).toMatch(/^scaffold:/);
    expect(assignWork(crowd.slice(1), book, 3).get(last)!.site).toBe("market");
  });

  test("a kept market spot past the cap is given up", () => {
    const next = assignWork(traders(1), { g00: { site: "market", n: MARKET_SPOTS.length + 4 } }, 3).get("g00")!;
    expect(next.site).toBe("market");
    expect(next.n).toBeLessThan(MARKET_SPOTS.length);
  });

  test("every spot stands behind the Market label, apart from the others and off the Square's well", () => {
    for (const spot of MARKET_SPOTS) expect(spot.x + spot.y).toBeLessThan(MARKET.x + MARKET.y - 0.8);
    for (let i = 0; i < MARKET_SPOTS.length; i++) {
      for (let j = i + 1; j < MARKET_SPOTS.length; j++) expect(Math.hypot(MARKET_SPOTS[i]!.x - MARKET_SPOTS[j]!.x, MARKET_SPOTS[i]!.y - MARKET_SPOTS[j]!.y)).toBeGreaterThan(0.7);
    }
    for (const spot of MARKET_SPOTS) expect(spot.x).toBeGreaterThan(0);
  });

  test("the spots are handed out from the label outward", () => {
    const work = assignWork(traders(MARKET_SPOTS.length), {}, 3);
    for (const w of work.values()) expect(w.at).toEqual(MARKET_SPOTS[w.n]!);
  });
});

describe("resource pockets", () => {
  test("with 60 projects every plot door has a grove, an outcrop and a pond within about 10 tiles", () => {
    const names = Array.from({ length: 60 }, (_, i) => `proj-${String(i).padStart(2, "0")}`);
    const parsed = parseSheet(names.map((n) => `[${n}]\n`).join("\n"));
    if (!parsed.ok) throw new Error(parsed.error.message);
    const v = buildVillage(parseBoard({ sessions: names.map((n, i) => ({ id: `s${i}`, project: n })) })!, { ...NO_SOURCES, sheet: parsed.sheet });
    expect(v.workshops).toHaveLength(60);
    const pockets = pocketsFor(v.rings);
    for (const w of v.workshops) {
      const d = doorOf(w.plot);
      for (const kind of ["grove", "outcrop", "pond"]) {
        const nearest = Math.min(...pockets.filter((p) => p.kind === kind).map((p) => Math.hypot(p.at.x - d.x, p.at.y - d.y)));
        expect(nearest).toBeLessThanOrEqual(REACH);
      }
    }
  });

  test("every Forge plot door reaches all three kinds too", () => {
    const pockets = pocketsFor(3);
    for (let i = 0; i < 8; i++) {
      const d = doorOf(forgePlot(i));
      for (const kind of ["grove", "outcrop", "pond"]) {
        const nearest = Math.min(...pockets.filter((p) => p.kind === kind).map((p) => Math.hypot(p.at.x - d.x, p.at.y - d.y)));
        expect(nearest).toBeLessThanOrEqual(REACH);
      }
    }
  });

  test("a pocket never sits on a plot and never moves when a ring is added", () => {
    const small = pocketsFor(2);
    const large = pocketsFor(4);
    expect(large.slice(0, small.length)).toEqual(small);
    for (const p of large) {
      for (let ring = 0; ring < 5; ring++) for (const plot of ringPlots(ring)) expect(Math.abs(p.at.x - plot.x) < 2.4 && Math.abs(p.at.y - plot.y) < 2).toBe(false);
      for (let f = 0; f < 8; f++) expect(Math.abs(p.at.x - forgePlot(f).x) < 2.4 && Math.abs(p.at.y - forgePlot(f).y) < 2).toBe(false);
    }
  });
});
