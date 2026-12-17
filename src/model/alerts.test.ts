import { describe, expect, test } from "bun:test";
import { alertsBetween, loadMuted, saveMuted, watchOf, type Watch } from "./alerts";
import type { PlateFacts } from "./plates";
import type { ChecksState } from "./pulls";
import { buildVillage } from "./village";

const NOW = new Date("2026-12-17T12:00:00.000Z");

function session(id: string, waiting: boolean) {
  return {
    id,
    project: "alpha",
    lastEventTs: NOW.toISOString(),
    ...(waiting && { turnWait: { since: NOW.toISOString() } }),
  };
}

function agents(states: Record<string, boolean>): Watch {
  const village = buildVillage({ sessions: Object.entries(states).map(([id, waiting]) => session(id, waiting)) });
  return watchOf(village, undefined, NOW);
}

function pr(number: number, checks: ChecksState, draft = false) {
  return { number, checks, draft };
}

function pulls(byProject: Record<string, ReturnType<typeof pr>[]>): Watch {
  const plates: Record<string, PlateFacts> = {};
  for (const [project, list] of Object.entries(byProject)) plates[project] = { pulls: list };
  return watchOf(undefined, plates, NOW);
}

describe("alerts between two village states", () => {
  test("an agent turning waiting gives the waiting alert once", () => {
    expect(alertsBetween(agents({ a: false, b: false }), agents({ a: true, b: false }))).toEqual(["waiting"]);
  });

  test("two agents turning waiting together still give one waiting alert", () => {
    expect(alertsBetween(agents({ a: false, b: false }), agents({ a: true, b: true }))).toEqual(["waiting"]);
  });

  test("a PR's checks turning fail gives the fail alert once", () => {
    expect(alertsBetween(pulls({ alpha: [pr(1, "pending")] }), pulls({ alpha: [pr(1, "fail")] }))).toEqual(["fail"]);
    expect(alertsBetween(pulls({ alpha: [pr(1, "pass")] }), pulls({ alpha: [pr(1, "fail")] }))).toEqual(["fail"]);
  });

  test("a PR becoming ready gives the ready alert once", () => {
    expect(alertsBetween(pulls({ alpha: [pr(1, "pending")] }), pulls({ alpha: [pr(1, "pass")] }))).toEqual(["ready"]);
    expect(alertsBetween(pulls({ alpha: [pr(1, "pass", true)] }), pulls({ alpha: [pr(1, "pass")] }))).toEqual(["ready"]);
  });

  test("an unchanged state gives nothing", () => {
    expect(alertsBetween(agents({ a: true }), agents({ a: true }))).toEqual([]);
    expect(alertsBetween(pulls({ alpha: [pr(1, "fail"), pr(2, "pass")] }), pulls({ alpha: [pr(1, "fail"), pr(2, "pass")] }))).toEqual([]);
  });

  test("the first state after load gives nothing, however much is already waiting, failing or ready", () => {
    const loaded = watchOf(
      buildVillage({ sessions: [session("a", true)] }),
      { alpha: { pulls: [pr(1, "fail"), pr(2, "pass")] } },
      NOW,
    );
    expect(alertsBetween(watchOf(undefined, undefined, NOW), loaded)).toEqual([]);
  });

  test("the PRs arriving after the board are a first state too", () => {
    const board = agents({ a: false });
    expect(alertsBetween(board, { ...board, ...pulls({ alpha: [pr(1, "fail"), pr(2, "pass")] }) })).toEqual([]);
  });

  test("the open agent's waiting is silent while another agent's is not", () => {
    expect(alertsBetween(agents({ a: false }), agents({ a: true }), "a")).toEqual([]);
    expect(alertsBetween(agents({ a: false, b: false }), agents({ a: true, b: true }), "a")).toEqual(["waiting"]);
  });

  test("a draft PR and a PR with checks none never give the ready alert", () => {
    expect(alertsBetween(pulls({ alpha: [pr(1, "pending", true)] }), pulls({ alpha: [pr(1, "pass", true)] }))).toEqual([]);
    expect(alertsBetween(pulls({ alpha: [pr(1, "pending")] }), pulls({ alpha: [pr(1, "none")] }))).toEqual([]);
  });

  test("an agent or a PR first seen in its state gives nothing, since no transition was watched", () => {
    expect(alertsBetween(agents({ a: false }), agents({ a: false, b: true }))).toEqual([]);
    expect(alertsBetween(pulls({ alpha: [] }), pulls({ alpha: [pr(1, "fail"), pr(2, "pass")] }))).toEqual([]);
  });

  test("PRs are told apart by workshop as well as by number", () => {
    const before = pulls({ alpha: [pr(1, "pending")], beta: [pr(1, "fail")] });
    expect(alertsBetween(before, pulls({ alpha: [pr(1, "fail")], beta: [pr(1, "fail")] }))).toEqual(["fail"]);
  });

  test("several events at once give each of their alerts", () => {
    const before = { ...agents({ a: false }), ...pulls({ alpha: [pr(1, "pending"), pr(2, "pending")] }) };
    const after = { ...agents({ a: true }), ...pulls({ alpha: [pr(1, "fail"), pr(2, "pass")] }) };
    expect(alertsBetween(before, after)).toEqual(["waiting", "fail", "ready"]);
  });
});

describe("the mute setting", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };

  test("sound is on by default, and a mute survives a reload", () => {
    const storage = memory();
    expect(loadMuted(storage)).toBe(false);
    saveMuted(storage, true);
    expect(loadMuted(storage)).toBe(true);
    saveMuted(storage, false);
    expect(loadMuted(storage)).toBe(false);
  });

  test("a storage the browser denies leaves sound on and the toggle working", () => {
    const denied = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadMuted(denied)).toBe(false);
    expect(() => saveMuted(denied, true)).not.toThrow();
    expect(loadMuted(undefined)).toBe(false);
  });
});
