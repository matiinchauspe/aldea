import { describe, expect, test } from "bun:test";
import { parseBoard } from "./board";
import { computeContextTrack } from "./contextbar";
import { contextBarOf, countStates, nextInState, stateOf } from "./states";
import { buildVillage } from "./village";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();

const frame = {
  v: 1,
  policy: { stallMinutes: 10, contextThresholdTokens: 200_000, waitSeconds: 300 },
  sessions: [
    { id: "a-working", project: "p", lastEventTs: ago(1), contextTokens: 144_000 },
    { id: "b-waiting", project: "p", lastEventTs: ago(90), turnWait: { since: ago(90), backgroundCount: 0 } },
    { id: "c-native", project: "p", lastEventTs: ago(5), nativeWait: { kind: "permission_prompt", since: ago(5) } },
    { id: "d-stalled", project: "p", lastEventTs: ago(30), contextTokens: 230_000 },
    { id: "e-fresh", project: "p" },
    { id: "f-ended", project: "p", endedAt: ago(2), lastEventTs: ago(3) },
  ],
  inbox: [],
};

const board = parseBoard(frame)!;
const village = buildVillage(board);
const apprentice = (id: string) => village.apprentices.find((a) => a.id === id)!;

describe("apprentice states over a board frame", () => {
  test("the policy and the session facts come through the parse", () => {
    expect(board.policy).toEqual({ stallMinutes: 10, contextThresholdTokens: 200_000 });
    expect(apprentice("b-waiting").facts.waitingForHuman).toBe(true);
    expect(apprentice("c-native").facts.waitingForHuman).toBe(true);
    expect(apprentice("a-working").facts.waitingForHuman).toBe(false);
  });

  test("each session lands in the state Tenaza's ladder gives it", () => {
    const states = Object.fromEntries(village.apprentices.map((a) => [a.id, stateOf(a, village, NOW)]));
    expect(states).toEqual({
      "a-working": "working",
      "b-waiting": "waiting",
      "c-native": "waiting",
      "d-stalled": "stalled",
      "e-fresh": "working",
    });
  });

  test("the same session turns stalled as the clock ticks, with no new frame", () => {
    const later = new Date(NOW.getTime() + 20 * 60_000);
    expect(stateOf(apprentice("a-working"), village, NOW)).toBe("working");
    expect(stateOf(apprentice("a-working"), village, later)).toBe("stalled");
  });

  test("a board without a policy never stalls", () => {
    const bare = buildVillage({ sessions: board.sessions });
    expect(stateOf(bare.apprentices.find((a) => a.id === "d-stalled")!, bare, NOW)).toBe("working");
  });

  test("the counters are the working and waiting sessions of the payload", () => {
    expect(countStates(village, NOW)).toEqual({ working: 2, waiting: 2 });
  });
});

describe("next in a state", () => {
  test("reaches each waiting apprentice in turn and wraps around", () => {
    const first = nextInState(village, NOW, "waiting");
    const second = nextInState(village, NOW, "waiting", first?.id);
    const third = nextInState(village, NOW, "waiting", second?.id);
    expect([first?.id, second?.id, third?.id]).toEqual(["b-waiting", "c-native", "b-waiting"]);
  });

  test("is undefined when nobody waits", () => {
    expect(nextInState(buildVillage({ sessions: [{ id: "x", project: "p" }] }), NOW, "waiting")).toBeUndefined();
  });

  test("walks the working apprentices the same way, leaving the stalled out", () => {
    const first = nextInState(village, NOW, "working");
    const second = nextInState(village, NOW, "working", first?.id);
    const third = nextInState(village, NOW, "working", second?.id);
    expect([first?.id, second?.id, third?.id]).toEqual(["a-working", "e-fresh", "a-working"]);
  });

  test("continues past a current that stopped waiting", () => {
    expect(nextInState(village, NOW, "waiting", "a-working")?.id).toBe("b-waiting");
    expect(nextInState(village, NOW, "waiting", "z-gone")?.id).toBe("b-waiting");
  });
});

describe("context bar", () => {
  test("shows absolute tokens against the threshold, on Tenaza's cells", () => {
    const bar = contextBarOf(apprentice("a-working"), village)!;
    expect(bar.label).toBe("144k / 200k");
    expect(bar.track).toEqual(computeContextTrack(144_000, 200_000));
    expect(bar.track).toMatchObject({ cells: 15, thresholdCell: 10, beforeFilled: 7, overFilled: 0, flagged: false });
  });

  test("past the threshold the over segment fills and the bar is flagged", () => {
    const bar = contextBarOf(apprentice("d-stalled"), village)!;
    expect(bar.label).toBe("230k / 200k");
    expect(bar.track).toMatchObject({ beforeFilled: 10, overFilled: 2, flagged: true });
  });

  test("a session with no sample has no bar", () => {
    expect(contextBarOf(apprentice("e-fresh"), village)).toBeUndefined();
  });
});
