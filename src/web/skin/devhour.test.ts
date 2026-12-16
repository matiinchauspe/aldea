import { describe, expect, test } from "bun:test";
import { parseBoard } from "../../model/board";
import { stateOf } from "../../model/states";
import { buildVillage } from "../../model/village";
import { devHourReducer, parseTime, SCRUB, skyView } from "./devhour";

describe("parseTime", () => {
  test("reads an hour with or without minutes", () => {
    expect(parseTime("?time=19:00")).toBe(19);
    expect(parseTime("?time=7:30")).toBe(7.5);
    expect(parseTime("?time=23")).toBe(23);
  });

  test("24 wraps to midnight", () => {
    expect(parseTime("?time=24:00")).toBe(0);
  });

  test("a missing or malformed value leaves the sky live", () => {
    for (const search of ["", "?x=1", "?time=", "?time=noon", "?time=25:00", "?time=10:75", "?time=-3"]) {
      expect(parseTime(search), search).toBeUndefined();
    }
  });

  test("past 24:00 is rejected rather than wrapped", () => {
    for (const search of ["?time=24:15", "?time=24:59"]) expect(parseTime(search), search).toBeUndefined();
  });
});

describe("devHourReducer", () => {
  test("T steps six hours from the set hour and wraps past 24", () => {
    expect(devHourReducer(7, { kind: "step", real: 3 })).toBe(13);
    expect(devHourReducer(23, { kind: "step", real: 3 })).toBe(5);
    expect(devHourReducer(18.5, { kind: "step", real: 3 })).toBe(0);
  });

  test("the first step starts from the real hour, dropping its minutes", () => {
    expect(devHourReducer(undefined, { kind: "step", real: 14.75 })).toBe(20);
  });

  test("the slider sets the hour and Live clears it", () => {
    const set = devHourReducer(undefined, { kind: "set", hour: 21.25 });
    expect(set).toBe(21.25);
    expect(devHourReducer(set, { kind: "live" })).toBeUndefined();
  });

  test("the slider's last step is the last quarter before midnight, so its end never snaps back to 0", () => {
    expect(SCRUB.max).toBe(24 - SCRUB.step);
    expect(devHourReducer(undefined, { kind: "set", hour: SCRUB.max })).toBe(SCRUB.max);
  });
});

describe("skyView", () => {
  const noon = new Date(2026, 11, 15, 12, 0, 0);

  test("shows the real hour while live and the forced one in dev", () => {
    expect(skyView(undefined, noon)).toEqual({ hour: 12, phase: "day", time: "12:00", dev: false });
    expect(skyView(23, noon)).toEqual({ hour: 23, phase: "night", time: "23:00", dev: true });
  });
});

describe("the dev hour and the session clock", () => {
  const now = new Date("2026-12-15T12:00:00.000Z");
  const frame = {
    v: 1,
    policy: { stallMinutes: 10, contextThresholdTokens: 200_000, waitSeconds: 300 },
    sessions: [{ id: "a", project: "p", lastEventTs: new Date(now.getTime() - 60_000).toISOString() }],
    inbox: [],
  };
  const village = buildVillage(parseBoard(frame)!);

  test("forcing night leaves a live session working, because stall is read from the real clock", () => {
    expect(skyView(23, now).phase).toBe("night");
    expect(stateOf(village.apprentices[0]!, village, now)).toBe("working");
  });
});
