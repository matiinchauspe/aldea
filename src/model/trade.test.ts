import { describe, expect, test } from "bun:test";
import { parseBoard } from "./board";
import { buildVillage, NO_SOURCES, rememberGathering, type Apprentice, type Sources } from "./village";

const START = Date.parse("2026-12-14T10:00:00.000Z");

/** One tool call per entry: `[seconds from start, tool, Bash command]`. */
type Call = [number, string, string?];

function boardAt([s, name, command]: Call) {
  return parseBoard({
    sessions: [
      {
        id: "a",
        project: "p",
        lastTool: { name, ts: new Date(START + s * 1000).toISOString() },
        ...(command && { lastSignal: { kind: "shell", tool: "Bash", command } }),
      },
    ],
  })!;
}

/** Carries the gathering from build to build, as the server does. */
function replay(calls: Call[], memory: Partial<Sources> = {}): { seen: Apprentice[]; memory: Partial<Sources> } {
  const seen: Apprentice[] = [];
  for (const call of calls) {
    const village = buildVillage(boardAt(call), { ...NO_SOURCES, ...memory });
    memory = rememberGathering(village);
    seen.push(village.apprentices[0]!);
  }
  return { seen, memory };
}

const every = (from: number, to: number, step: number, name: string, command?: string): Call[] => {
  const out: Call[] = [];
  for (let s = from; s < to; s += step) out.push([s, name, command]);
  return out;
};

describe("trade over a sequence of boards", () => {
  test("the first call sets the trade at once", () => {
    const { seen } = replay([[0, "Read"]]);
    expect(seen[0]!.trade).toBe("read");
    expect(seen[0]!.work?.activity).toBe("read");
  });

  test("a trade holds through a short burst of another activity", () => {
    const { seen } = replay([...every(0, 60, 3, "Read"), ...every(60, 72, 3, "Edit"), ...every(72, 90, 3, "Read")]);
    expect(seen.every((a) => a.trade === "read")).toBe(true);
    expect(new Set(seen.map((a) => a.work?.site)).size).toBe(1);
    expect(seen.some((a) => a.activity === "edit")).toBe(true);
  });

  test("a trade switches on a sustained run of another activity, not before it has lasted", () => {
    const { seen } = replay([...every(0, 60, 3, "Read"), ...every(60, 150, 3, "Edit")]);
    const switched = seen.findIndex((a) => a.trade === "edit");
    expect(switched).toBeGreaterThan(-1);
    const at = 60 + (switched - 20) * 3;
    expect(at).toBeGreaterThanOrEqual(80);
    expect(at).toBeLessThanOrEqual(110);
    expect(seen.slice(switched).every((a) => a.trade === "edit" && a.work?.site === "scaffold:p")).toBe(true);
  });

  test("tool calls that alternate every few seconds keep one trade and one site", () => {
    const calls: Call[] = Array.from({ length: 80 }, (_, i) => (i % 2 ? [i * 3, "Bash", "bun test"] : [i * 3, "Read"]));
    const { seen } = replay(calls);
    expect(new Set(seen.map((a) => a.trade))).toEqual(new Set(["read"]));
    expect(new Set(seen.map((a) => `${a.work?.site}#${a.work?.n}`)).size).toBe(1);
    expect(new Set(seen.map((a) => a.activity))).toEqual(new Set(["read", "run"]));
  });

  test("the poll rebuilding from the same board counts no new call", () => {
    const { memory } = replay(every(0, 60, 3, "Read"));
    const stuck: Call[] = Array.from({ length: 30 }, () => [61, "Edit"]);
    const { seen } = replay(stuck, memory);
    expect(seen.every((a) => a.trade === "read")).toBe(true);
  });

  test("a tool the table does not name leaves the trade alone", () => {
    const { seen } = replay([...every(0, 30, 3, "Read"), ...every(30, 90, 3, "TodoWrite")]);
    expect(seen.every((a) => a.trade === "read")).toBe(true);
  });

  test("an ended session's history is dropped", () => {
    const { memory } = replay([[0, "Read"]]);
    const gone = buildVillage(parseBoard({ sessions: [{ id: "a", project: "p", endedAt: "2026-12-14T10:01:00.000Z" }] })!, { ...NO_SOURCES, ...memory });
    expect(rememberGathering(gone).trades).toEqual({});
  });

  test("the village streamed to the page carries the trade but not the call history", () => {
    const village = buildVillage(boardAt([0, "Read"]));
    const sent = JSON.parse(JSON.stringify(village));
    expect(sent.apprentices[0].trade).toBe("read");
    expect(JSON.stringify(sent)).not.toContain("calls");
  });
});
