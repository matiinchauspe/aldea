import { describe, expect, test } from "bun:test";
import { sessionState } from "./sessionstate";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const MINUTE = 60_000;
const quiet = (minutes: number) => new Date(NOW.getTime() - minutes * MINUTE).toISOString();
const state = (facts: Parameters<typeof sessionState>[0]) => sessionState(facts, NOW, 10 * MINUTE);

describe("Tenaza's ladder, as aldea copies it", () => {
  test("ended beats waiting", () => {
    expect(state({ ended: true, waitingForHuman: true, lastEventTs: quiet(1) })).toBe("ended");
  });

  test("waiting beats stalled", () => {
    expect(state({ ended: false, waitingForHuman: true, lastEventTs: quiet(60) })).toBe("waiting");
  });

  test("silence past the threshold is stalled, within it is working", () => {
    expect(state({ ended: false, waitingForHuman: false, lastEventTs: quiet(11) })).toBe("stalled");
    expect(state({ ended: false, waitingForHuman: false, lastEventTs: quiet(9) })).toBe("working");
  });

  test("no lastEventTs is never stalled", () => {
    expect(state({ ended: false, waitingForHuman: false })).toBe("working");
  });
});
