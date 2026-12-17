import { describe, expect, test } from "bun:test";
import { badgesOf, sourceLine, tagOf, tribesOf } from "./plates";
import type { Apprentice, Village } from "./village";

const NO_LABEL = "no label yet…";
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
    const tag = tagOf(person({ ticket: "#12", contextTokens: 78_400 }), village, NO_LABEL);
    expect(tag).toEqual({ ticket: "#12", project: "fragua", tokens: "78k", flagged: false });
  });

  test("a session with no ticket reads as unlabelled", () => {
    expect(tagOf(person({}), village, NO_LABEL).ticket).toBe(NO_LABEL);
  });

  test("tokens at the threshold are flagged by Tenaza's number, never a percentage of ours", () => {
    expect(tagOf(person({ contextTokens: 200_000 }), village, NO_LABEL).flagged).toBe(true);
    expect(tagOf(person({ contextTokens: 199_000 }), village, NO_LABEL).flagged).toBe(false);
  });

  test("no tokens reported, or no policy, leaves the tokens off and unflagged", () => {
    expect(tagOf(person({}), village, NO_LABEL).tokens).toBeUndefined();
    const bare = tagOf(person({ contextTokens: 300_000 }), { ...village, policy: undefined }, NO_LABEL);
    expect(bare).toMatchObject({ tokens: "300k", flagged: false });
  });

  test("outside a workshop the project reads as the folder name", () => {
    const tag = tagOf(person({ place: "square", project: "/home/me/code/aldea" }), village, NO_LABEL);
    expect(tag.project).toBe("aldea");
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
