import { describe, expect, test } from "bun:test";
import { parseBoard } from "./board";
import { board } from "./fixtures";
import { buildVillage, plotFor, projectName } from "./village";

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
    expect(buildVillage({ sessions: [] })).toEqual({ workshops: [], apprentices: [] });
  });
});

describe("plots", () => {
  test("no two of the first 60 plots overlap, and none sits on the Square", () => {
    const plots = Array.from({ length: 60 }, (_, i) => plotFor(i));
    for (const [i, a] of plots.entries()) {
      expect(Math.hypot(a.x, a.y)).toBeGreaterThan(6);
      for (const b of plots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(5);
    }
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
