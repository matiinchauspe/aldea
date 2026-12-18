import { describe, expect, test } from "bun:test";
import { badgesOf, datumOf, nameOf, sourceLine, tagOf, tribesOf, type AgentWords } from "./plates";
import type { Apprentice, Village } from "./village";

const WORDS: AgentWords = { since: (time) => `since ${time}`, waiting: (minutes) => `waiting ${minutes} min` };
const at = (h: number, m: number) => new Date(2026, 0, 5, h, m);
const village: Village = {
  workshops: [{ project: "fragua", name: "fragua", plot: { x: 0, y: 0 }, inForge: true, tier: "cabin" }],
  apprentices: [],
  outskirts: { x: 0, y: 0 },
  policy: { stallMinutes: 10, contextThresholdTokens: 200_000 },
  world: 1,
};

const person = (over: Partial<Apprentice>): Apprentice => ({
  id: "a",
  project: "fragua",
  place: "workshop",
  nameplate: "x",
  facts: { ended: false, waitingForHuman: false },
  ...over,
});

describe("workshop plate badges", () => {
  test("open tickets and each PR show with their checks glyph", () => {
    const badges = badgesOf({
      tickets: 3,
      pulls: [
        { number: 41, checks: "fail", draft: false },
        { number: 3, checks: "pass", draft: false },
      ],
    });
    expect(badges.map((b) => b.text)).toEqual(["▤ 3", "PR #41 ✕", "PR #3 ✓"]);
  });

  test("pending checks wait with an hourglass, no checks show the bare number", () => {
    const badges = badgesOf({
      pulls: [
        { number: 7, checks: "pending", draft: false },
        { number: 8, checks: "none", draft: false },
      ],
    });
    expect(badges.map((b) => b.text)).toEqual(["PR #7 ⏳", "PR #8"]);
  });

  test("no tickets, an unknown count and no PRs draw nothing", () => {
    expect(badgesOf({ tickets: 0, pulls: [] })).toEqual([]);
    expect(badgesOf({ pulls: [] })).toEqual([]);
    expect(badgesOf(undefined)).toEqual([]);
  });

  test("past two PRs the rest collapse into a count", () => {
    const pulls = [5, 4, 3, 2].map((number) => ({ number, checks: "pass" as const, draft: false }));
    expect(badgesOf({ pulls }).map((b) => b.text)).toEqual(["PR #5 ✓", "PR #4 ✓", "+2"]);
  });
});

describe("workshop plate source line", () => {
  test("a Linear team reads as the sheet names it, an artifacts folder as its path under the workspace, joined", () => {
    expect(sourceLine(["linear:RES", "artifacts:yunque"], "no ticket source")).toBe("linear:RES · .yun/artifacts/yunque");
    expect(sourceLine(["artifacts:yunque"], "no ticket source")).toBe(".yun/artifacts/yunque");
  });

  test("a plate with no sources says so", () => {
    expect(sourceLine(undefined, "no ticket source")).toBe("no ticket source");
  });
});

describe("apprentice tag", () => {
  test("ticket and project once, tokens abbreviated", () => {
    const tag = tagOf(person({ ticket: "#12", contextTokens: 78_400 }), village, WORDS);
    expect(tag).toEqual({ name: "#12", project: "fragua", tokens: "78k", flagged: false });
  });

  test("a session with no ticket is named by its start time", () => {
    expect(tagOf(person({ startedAt: at(14, 2).toISOString() }), village, WORDS).name).toBe("since 14:02");
  });

  test("tokens at the threshold are flagged by Tenaza's number, never a percentage of ours", () => {
    expect(tagOf(person({ contextTokens: 200_000 }), village, WORDS).flagged).toBe(true);
    expect(tagOf(person({ contextTokens: 199_000 }), village, WORDS).flagged).toBe(false);
  });

  test("no tokens reported, or no policy, leaves the tokens off and unflagged", () => {
    expect(tagOf(person({}), village, WORDS).tokens).toBeUndefined();
    const bare = tagOf(person({ contextTokens: 300_000 }), { ...village, policy: undefined }, WORDS);
    expect(bare).toMatchObject({ tokens: "300k", flagged: false });
  });

  test("outside a workshop the project reads as the folder name", () => {
    const tag = tagOf(person({ place: "square", project: "/home/me/code/aldea" }), village, WORDS);
    expect(tag.project).toBe("aldea");
  });
});

describe("agent name", () => {
  test("the ticket wins over the start time", () => {
    expect(nameOf(person({ ticket: "v6/04", startedAt: at(9, 5).toISOString() }), WORDS)).toBe("v6/04");
  });

  test("without a ticket the start time is the name, padded to the clock", () => {
    expect(nameOf(person({ startedAt: at(9, 5).toISOString() }), WORDS)).toBe("since 09:05");
  });

  test("two unlabelled agents started at different times read differently", () => {
    const names = [at(14, 2), at(15, 40)].map((d) => nameOf(person({ startedAt: d.toISOString() }), WORDS));
    expect(new Set(names).size).toBe(2);
  });

  test("with neither, the head of the id still tells agents apart", () => {
    expect(nameOf(person({ id: "abcdef123" }), WORDS)).toBe("abcdef");
    expect(nameOf(person({ id: "abcdef123", startedAt: "not a date" }), WORDS)).toBe("abcdef");
  });
});

describe("agent state datum", () => {
  const now = at(12, 0);

  test("waiting shows whole minutes since the wait began", () => {
    const waitingSince = new Date(now.getTime() - 5 * 60_000 - 30_000).toISOString();
    expect(datumOf(person({ waitingSince }), "waiting", WORDS, now)).toBe("waiting 5 min");
  });

  test("a wait stamped in the future never reads negative", () => {
    const waitingSince = new Date(now.getTime() + 60_000).toISOString();
    expect(datumOf(person({ waitingSince }), "waiting", WORDS, now)).toBe("waiting 0 min");
  });

  test("working shows what it is doing, flattened and cut", () => {
    expect(datumOf(person({ doing: "bun test\n  --watch" }), "working", WORDS, now)).toBe("bun test --watch");
    const long = datumOf(person({ doing: "x".repeat(200) }), "working", WORDS, now)!;
    expect(long).toHaveLength(60);
    expect(long.endsWith("…")).toBe(true);
  });

  test("working with nothing to show, or any other state, has no datum", () => {
    expect(datumOf(person({}), "working", WORDS, now)).toBeUndefined();
    expect(datumOf(person({ doing: "Bash" }), "stalled", WORDS, now)).toBeUndefined();
    expect(datumOf(person({ doing: "Bash" }), "ended", WORDS, now)).toBeUndefined();
    expect(datumOf(person({}), "waiting", WORDS, now)).toBeUndefined();
  });
});

describe("tribe", () => {
  test("a workshop's tribe is every agent at it, whatever it is doing; the Outskirts and the Square join none", () => {
    const v: Village = {
      ...village,
      workshops: [...village.workshops, { project: "reservee", name: "reservee", plot: { x: 9, y: 9 }, inForge: false, tier: "house" }],
      apprentices: [
        person({ id: "1" }),
        person({ id: "2", project: "reservee" }),
        person({ id: "3", project: "reservee", facts: { ended: false, waitingForHuman: true } }),
        person({ id: "4", project: "reservee", place: "outskirts" }),
        person({ id: "5", project: "reservee", place: "square" }),
      ],
    };
    const tribes = tribesOf(v);
    expect(tribes.get("reservee")).toBe(2);
    expect(tribes.get("fragua")).toBe(1);
  });

  test("a workshop with no agents has no tribe", () => {
    expect(tribesOf(village).get("fragua")).toBeUndefined();
  });
});
