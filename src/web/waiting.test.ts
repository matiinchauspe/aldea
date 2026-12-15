import { describe, expect, test } from "bun:test";
import { buildVillage, NO_SOURCES } from "../model/village";
import { selectionOf, waitingTarget } from "./waiting";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const waiting = (id: string, project: string) => ({
  id,
  project,
  lastEventTs: NOW.toISOString(),
  turnWait: { since: NOW.toISOString(), backgroundCount: 0 },
});

const village = buildVillage(
  { sessions: [waiting("a", "alpha"), { id: "b", project: "alpha", lastEventTs: NOW.toISOString() }, waiting("c", "beta"), waiting("d", "camp")] },
  { ...NO_SOURCES, outside: new Set(["camp"]) },
);

describe("the next waiting target", () => {
  test("cycles through the waiting apprentices in id order and wraps", () => {
    const ids: string[] = [];
    let current: string | undefined;
    for (let i = 0; i < 4; i++) {
      current = waitingTarget(village, NOW, current)?.apprentice.id;
      ids.push(current!);
    }
    expect(ids).toEqual(["a", "c", "d", "a"]);
  });

  test("a workshop apprentice selects its workshop", () => {
    expect(waitingTarget(village, NOW)?.selection).toEqual({ project: "alpha" });
    expect(waitingTarget(village, NOW, "a")?.selection).toEqual({ project: "beta" });
  });

  test("an Outskirts apprentice selects the Outskirts panel", () => {
    expect(waitingTarget(village, NOW, "c")?.selection).toEqual({});
  });

  test("a Square apprentice opens no panel", () => {
    const held = village.apprentices.find((a) => a.id === "a")!;
    expect(selectionOf({ ...held, place: "square" })).toBeUndefined();
  });

  test("is undefined when nobody waits", () => {
    expect(waitingTarget(buildVillage({ sessions: [{ id: "x", project: "p", lastEventTs: NOW.toISOString() }] }), NOW)).toBeUndefined();
  });
});
