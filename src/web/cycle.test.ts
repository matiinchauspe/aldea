import { describe, expect, test } from "bun:test";
import type { PlateFacts } from "../model/plates";
import { buildVillage, NO_SOURCES } from "../model/village";
import { cycleTarget, selectionOf } from "./cycle";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const waiting = (id: string, project: string) => ({
  id,
  project,
  lastEventTs: NOW.toISOString(),
  turnWait: { since: NOW.toISOString(), backgroundCount: 0 },
});
const working = (id: string, project: string) => ({ id, project, lastEventTs: NOW.toISOString() });

const village = buildVillage(
  {
    sessions: [waiting("a", "alpha"), working("b", "alpha"), waiting("c", "beta"), waiting("d", "camp"), working("e", "gamma"), working("f", "beta")],
  },
  { ...NO_SOURCES, outside: new Set(["camp"]) },
);

const pull = (checks: "pass" | "fail" | "pending", draft = false) => ({ number: 1, checks, draft });
const plates: Record<string, PlateFacts> = {
  alpha: { pulls: [pull("pass")] },
  beta: { pulls: [pull("fail"), pull("pending")] },
  gamma: { pulls: [pull("pass"), pull("pass", true)] },
};

function walk(counter: Parameters<typeof cycleTarget>[0], times: number, from: (p: ReturnType<typeof cycleTarget>) => string | undefined, p = plates) {
  const seen: (string | undefined)[] = [];
  let current: string | undefined;
  for (let i = 0; i < times; i++) {
    current = from(cycleTarget(counter, village, p, NOW, current));
    seen.push(current);
  }
  return seen;
}
const agentId = (target: ReturnType<typeof cycleTarget>) => (target?.kind === "agent" ? target.apprentice.id : undefined);
const project = (target: ReturnType<typeof cycleTarget>) => target?.selection?.project;

describe("each top-bar counter's next target", () => {
  test("waiting cycles through the waiting agents in id order and wraps", () => {
    expect(walk("waiting", 4, agentId)).toEqual(["a", "c", "d", "a"]);
  });

  test("working cycles through the working agents and wraps", () => {
    expect(walk("working", 4, agentId)).toEqual(["b", "e", "f", "b"]);
  });

  test("ready cycles through the workshops holding a ready PR and wraps", () => {
    expect(walk("ready", 3, project)).toEqual(["alpha", "gamma", "alpha"]);
  });

  test("failing cycles through the workshops whose checks fail", () => {
    expect(walk("failing", 2, project)).toEqual(["beta", "beta"]);
  });

  test("an agent counter opens the agent's workshop, the Outskirts panel for a camper", () => {
    expect(cycleTarget("waiting", village, plates, NOW)?.selection).toEqual({ project: "alpha" });
    expect(cycleTarget("waiting", village, plates, NOW, "c")?.selection).toEqual({});
  });

  test("a PR counter opens its workshop", () => {
    expect(cycleTarget("ready", village, plates, NOW)).toEqual({ kind: "workshop", selection: { project: "alpha" } });
  });

  test("a Square apprentice opens no panel", () => {
    const held = village.apprentices.find((a) => a.id === "a")!;
    expect(selectionOf({ ...held, place: "square" })).toBeUndefined();
  });

  test("is undefined with nothing in that state", () => {
    const calm = buildVillage({ sessions: [{ id: "x", project: "p", lastEventTs: NOW.toISOString() }] });
    expect(cycleTarget("waiting", calm, {}, NOW)).toBeUndefined();
    expect(cycleTarget("failing", village, { alpha: { pulls: [pull("pass")] } }, NOW)).toBeUndefined();
    expect(cycleTarget("ready", village, undefined, NOW)).toBeUndefined();
  });
});
