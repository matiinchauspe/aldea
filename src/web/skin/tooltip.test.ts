import { describe, expect, test } from "bun:test";
import type { Board, BoardSession } from "../../model/board";
import type { Sheet } from "../../model/sheet";
import { nameFor } from "../../model/names";
import { buildVillage, rememberGathering, type Village } from "../../model/village";
import type { Hits } from "./pick";
import { campOutline } from "./props";
import { hoveredAt, placeTip, tipOf } from "./tooltip";

const NOW = new Date("2026-12-15T12:00:00Z");
const POLICY = { stallMinutes: 30, contextThresholdTokens: 200_000 };

function session(id: string, project: string, extra: Partial<BoardSession> = {}): BoardSession {
  return { id, project, lastEventTs: NOW.toISOString(), ...extra } as BoardSession;
}

function village(sessions: BoardSession[], sheet: Sheet = new Map(), commits: Record<string, number> = {}, outside: string[] = []): Village {
  const board = { sessions, policy: POLICY } as Board;
  return buildVillage(board, { sheet, slots: {}, commits, outside: new Set(outside) });
}

const SHEET: Sheet = new Map([
  ["tenaza", { repo: "o/tenaza", forge: true }],
  ["reservee", { repo: "o/reservee", forge: false, color: "#3366cc" }],
  ["norepo", { forge: false }],
] as never);

describe("an apprentice's tooltip", () => {
  test("names it, its workshop, what it is doing and its context against Tenaza's threshold", () => {
    const v = village([session("a", "reservee", { ticket: "RES-12", contextTokens: 150_000, lastTool: { name: "Edit" } } as never)], SHEET, { "o/reservee": 300 });
    const tip = tipOf({ kind: "apprentice", id: "a" }, v, "en", NOW)!;
    expect(tip.title).toBe("RES-12");
    expect(tip.swatch).toBe("#3366cc");
    expect(tip.lines.map((l) => l.text)).toEqual(["reservee · editing code", "Edit"]);
    expect(tip.bar?.label).toBe("context 150k / 200k (Tenaza threshold)");
    expect(tip.bar?.track.beforeFilled).toBe(8);
    expect(tip.hint).toBe("Click to open its terminal");
  });

  test("reads in Spanish", () => {
    const v = village([session("a", "reservee", { ticket: "RES-12", contextTokens: 150_000, lastTool: { name: "Read" } } as never)], SHEET);
    const tip = tipOf({ kind: "apprentice", id: "a" }, v, "es", NOW)!;
    expect(tip.lines[0]!.text).toBe("reservee · leyendo código");
    expect(tip.bar?.label).toBe("contexto 150k / 200k (umbral de Tenaza)");
    expect(tip.hint).toBe("Click para abrir su terminal");
  });

  test("a waiting apprentice says so before its tool, and an unlabelled one in the Outskirts says where it camps", () => {
    const waiting = village([session("a", "reservee", { ticket: "RES-1", turnWait: { since: NOW.toISOString() }, lastTool: { name: "Edit" } } as never)], SHEET);
    const waitingTip = tipOf({ kind: "apprentice", id: "a" }, waiting, "en", NOW)!;
    expect(waitingTip.lines.map((l) => l.text)).toEqual(["reservee · waiting on you", "waiting 0 min"]);
    const startedAt = new Date(2026, 0, 5, 14, 2).toISOString();
    const camping = village([session("b", "/home/me/stray", { startedAt } as never)], SHEET, {}, ["/home/me/stray"]);
    const tip = tipOf({ kind: "apprentice", id: "b" }, camping, "en", NOW)!;
    expect(tip.title).toBe(nameFor("b"));
    expect(tip.lines.map((l) => l.text)).toEqual(["Outskirts · working", "since 14:02"]);
    expect(tip.bar).toBeUndefined();
  });

  test("shows the current tool's activity, which may differ from the trade", () => {
    const at = (s: number) => new Date(NOW.getTime() + s * 1000).toISOString();
    const reading = village([session("a", "reservee", { lastTool: { name: "Read", ts: at(0) } })], SHEET);
    const board = { sessions: [session("a", "reservee", { lastTool: { name: "Edit", ts: at(3) } })], policy: POLICY } as Board;
    const v = buildVillage(board, { sheet: SHEET, slots: {}, commits: {}, outside: new Set(), ...rememberGathering(reading) });
    expect(v.apprentices[0]!.trade).toBe("read");
    expect(tipOf({ kind: "apprentice", id: "a" }, v, "en", NOW)!.lines[0]!.text).toBe("reservee · editing code");
  });

  test("an apprentice that has left has no tooltip", () => {
    expect(tipOf({ kind: "apprentice", id: "gone" }, village([]), "en", NOW)).toBeUndefined();
  });
});

describe("a workshop's tooltip", () => {
  test("a ring workshop gives its commits and tier", () => {
    const v = village([], SHEET, { "o/reservee": 1234 });
    const tip = tipOf({ kind: "workshop", project: "reservee" }, v, "en", NOW)!;
    expect(tip.title).toBe("Open reservee");
    expect(tip.lines.map((l) => l.text)).toEqual(["1,234 commits · Hall"]);
    expect(tipOf({ kind: "workshop", project: "reservee" }, v, "es", NOW)!.lines[0]!.text).toBe("1.234 commits · Salón");
  });

  test("names the tribe with its size first, counting only the agents at the workshop", () => {
    const v = village(
      [session("a", "reservee", { ticket: "RES-1" } as never), session("b", "reservee", { ticket: "RES-2" } as never), session("c", "tenaza", { ticket: "TEN-1" } as never)],
      SHEET,
      { "o/reservee": 1234, "o/tenaza": 80 },
    );
    expect(tipOf({ kind: "workshop", project: "reservee" }, v, "en", NOW)!.lines[0]!.text).toBe("tribe of 2 · 1,234 commits · Hall");
    expect(tipOf({ kind: "workshop", project: "reservee" }, v, "es", NOW)!.lines[0]!.text).toBe("tribu de 2 · 1.234 commits · Salón");
    expect(tipOf({ kind: "workshop", project: "tenaza" }, v, "en", NOW)!.lines[0]!.text).toBe("tribe of 1 · Station in The Forge · 80 commits");
  });

  test("a Forge station gets its own line, and a workshop with no repo gives only its tier", () => {
    const v = village([], SHEET, { "o/tenaza": 80 });
    expect(tipOf({ kind: "workshop", project: "tenaza" }, v, "en", NOW)!.lines[0]!.text).toBe("Station in The Forge · 80 commits");
    expect(tipOf({ kind: "workshop", project: "norepo" }, v, "en", NOW)!.lines[0]!.text).toBe("Cabin");
    expect(tipOf({ kind: "workshop", project: "tenaza" }, village([], SHEET, { "o/tenaza": 1 }), "en", NOW)!.lines[0]!.text).toBe("Station in The Forge · 1 commit");
  });

  test("the Outskirts camp says a click opens it, and gets its own line", () => {
    const tip = tipOf({ kind: "camp" }, village([]), "es", NOW)!;
    expect(tip.title).toBe("Abrir Afueras");
    expect(tip.lines[0]!.text).toBe("Campamento fuera de la aldea");
    expect(tipOf({ kind: "camp" }, village([]), "en", NOW)!.title).toBe("Open Outskirts");
  });
});

describe("a cluster's tooltip", () => {
  const ids = Array.from({ length: 9 }, (_, i) => `s${i}`);
  const v = village(
    ids.map((id, i) => session(id, i % 2 ? "reservee" : "tenaza", { ticket: `T-${i}` })),
    SHEET,
  );

  test("lists up to six members by ticket and workshop, each in its workshop's colour, then the rest as a count", () => {
    const tip = tipOf({ kind: "cluster", label: "Grove · 9", ids }, v, "en", NOW)!;
    expect(tip.title).toBe("Grove · 9");
    expect(tip.lines.map((l) => l.text)).toEqual(["T-0 · tenaza", "T-1 · reservee", "T-2 · tenaza", "T-3 · reservee", "T-4 · tenaza", "T-5 · reservee", "+3 more"]);
    expect(tip.lines[1]!.color).toBe("#3366cc");
    expect(tip.lines[6]!.color).toBeUndefined();
    expect(tipOf({ kind: "cluster", label: "Arboleda · 9", ids }, v, "es", NOW)!.lines.at(-1)!.text).toBe("+3 más");
  });

  test("says a click zooms in", () => {
    expect(tipOf({ kind: "cluster", label: "Grove · 9", ids }, v, "en", NOW)!.hint).toBe("Click to zoom in");
    expect(tipOf({ kind: "cluster", label: "Arboleda · 9", ids }, v, "es", NOW)!.hint).toBe("Click para acercar");
  });

  test("six or fewer members show no count", () => {
    const tip = tipOf({ kind: "cluster", label: "Grove · 6", ids: ids.slice(0, 6) }, v, "en", NOW)!;
    expect(tip.lines).toHaveLength(6);
  });
});

describe("what the pointer is over", () => {
  const apprentice = village([session("a", "reservee")], SHEET).apprentices[0]!;
  const workshop = village([], SHEET).workshops[0]!;
  const picks: Hits = {
    plates: [{ left: 45, top: 45, width: 30, height: 10, target: { kind: "cluster", at: [0, 0], label: "Grove · 3", ids: ["x", "y", "z"] } }],
    people: [{ apprentice, left: 40, right: 60, top: 40, bottom: 60 }],
    camp: [[200, 200], [260, 200], [260, 260], [200, 260]],
    buildings: [{ workshop, outline: [[0, 0], [100, 0], [100, 100], [0, 100]], reach: [[0, 0], [100, 0], [100, 100], [0, 100]] }],
  };

  test("a cluster badge sits over the people and buildings under it", () => {
    expect(hoveredAt(50, 50, picks)).toEqual({ kind: "cluster", label: "Grove · 3", ids: ["x", "y", "z"] });
  });

  test("then a person, then the camp, then a building", () => {
    expect(hoveredAt(42, 42, picks)).toEqual({ kind: "apprentice", id: apprentice.id });
    expect(hoveredAt(10, 10, picks)).toEqual({ kind: "workshop", project: workshop.project });
    expect(hoveredAt(230, 230, picks)).toEqual({ kind: "camp" });
    expect(hoveredAt(150, 150, picks)).toBeUndefined();
  });

  test("a Forge bay names the Forge, which lists its stations", () => {
    const v = village([], SHEET);
    const bay = { ...picks.buildings![0]!, forge: true };
    expect(hoveredAt(10, 10, { buildings: [bay] })).toEqual({ kind: "forge" });
    const tip = tipOf({ kind: "forge" }, v, "en", NOW)!;
    expect(tip.title).toBe("Open The Forge");
    expect(tip.lines.map((l) => l.text)).toEqual(["1 station"]);
    expect(tipOf({ kind: "forge" }, v, "es", NOW)!.lines[0]!.text).toBe("1 puesto");
  });

  test("the camp outline covers the tent standing at the clearing", () => {
    const outline = campOutline({ x: 0, y: 0 });
    expect(outline.length).toBeGreaterThan(3);
    const ys = outline.map((p) => p[1]);
    expect(Math.min(...ys)).toBeLessThan(-40);
  });
});

describe("where the tooltip goes", () => {
  const view = { width: 800, height: 600 };

  test("below and right of the pointer", () => {
    expect(placeTip({ x: 100, y: 100 }, { width: 120, height: 40 }, view)).toEqual({ x: 116, y: 118 });
  });

  test("never past the right or bottom edge, nor off the left or top", () => {
    expect(placeTip({ x: 780, y: 100 }, { width: 120, height: 40 }, view).x).toBe(800 - 120 - 8);
    const low = placeTip({ x: 100, y: 590 }, { width: 120, height: 40 }, view);
    expect(low.y + 40).toBeLessThanOrEqual(600 - 8);
    expect(low.y).toBeLessThan(590);
    expect(placeTip({ x: 5, y: 5 }, { width: 900, height: 700 }, view)).toEqual({ x: 8, y: 8 });
  });
});
