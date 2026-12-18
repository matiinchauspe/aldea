import { describe, expect, test } from "bun:test";
import { badgesOf, datumOf, initialsOf, labelOf, nameOf, startedOf, tagOf, tribesOf, waitingByProject, type AgentWords } from "./plates";
import { nameFor } from "./names";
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
  const pull = (number: number, checks: "pass" | "fail" | "pending" | "none", draft = false) => ({ number, checks, draft });

  test("a calm workshop gets no badge, whatever its tickets and pending or draft PRs", () => {
    expect(badgesOf({ board: [false, false, false, false], pulls: [pull(7, "pending"), pull(8, "none"), pull(9, "pass", true)] }, 0)).toEqual([]);
    expect(badgesOf({ pulls: [] }, 0)).toEqual([]);
    expect(badgesOf(undefined, 0)).toEqual([]);
  });

  test("waiting agents raise a count, before the PR badges", () => {
    expect(badgesOf({ pulls: [pull(3, "pass")] }, 2)).toEqual([
      { text: "2", tone: "waiting" },
      { text: "PR ✓", tone: "ready" },
    ]);
  });

  test("a ready PR and failing checks each raise one badge, counted past one", () => {
    expect(badgesOf({ pulls: [pull(41, "fail")] }, 0)).toEqual([{ text: "PR ✕", tone: "fail" }]);
    expect(badgesOf({ pulls: [pull(5, "pass"), pull(4, "pass"), pull(3, "fail"), pull(2, "fail"), pull(1, "fail")] }, 0)).toEqual([
      { text: "2 PR ✓", tone: "ready" },
      { text: "3 PR ✕", tone: "fail" },
    ]);
  });

  test("a failing draft still warns, since its checks are red", () => {
    expect(badgesOf({ pulls: [pull(6, "fail", true)] }, 0).map((b) => b.tone)).toEqual(["fail"]);
  });

  test("waiting is counted per workshop, only for agents that sit at one", () => {
    const waiting = (id: string, project: string, place: Apprentice["place"] = "workshop"): Apprentice =>
      person({ id, project, place, facts: { ended: false, waitingForHuman: true } });
    const v: Village = { ...village, apprentices: [waiting("a", "fragua"), waiting("b", "fragua"), waiting("c", "other"), waiting("d", "fragua", "square"), person({ id: "e" })] };
    const counted = waitingByProject(v, at(12, 0));
    expect(counted.get("fragua")).toBe(2);
    expect(counted.get("other")).toBe(1);
  });
});

describe("apprentice tag", () => {
  test("ticket and project once, tokens abbreviated", () => {
    const tag = tagOf(person({ ticket: "#12", contextTokens: 78_400 }), village);
    expect(tag).toEqual({ name: "#12", project: "fragua", tokens: "78k", flagged: false });
  });

  test("a session with no ticket is named by its given name", () => {
    expect(tagOf(person({ id: "3f2a9c1e" }), village).name).toBe(nameFor("3f2a9c1e"));
  });

  test("tokens at the threshold are flagged by Tenaza's number, never a percentage of ours", () => {
    expect(tagOf(person({ contextTokens: 200_000 }), village).flagged).toBe(true);
    expect(tagOf(person({ contextTokens: 199_000 }), village).flagged).toBe(false);
  });

  test("no tokens reported, or no policy, leaves the tokens off and unflagged", () => {
    expect(tagOf(person({}), village).tokens).toBeUndefined();
    const bare = tagOf(person({ contextTokens: 300_000 }), { ...village, policy: undefined });
    expect(bare).toMatchObject({ tokens: "300k", flagged: false });
  });

  test("outside a workshop the project reads as the folder name", () => {
    const tag = tagOf(person({ place: "square", project: "/home/me/code/aldea" }), village);
    expect(tag.project).toBe("aldea");
  });
});

const twin = (id: string) => {
  for (let i = 0; ; i++) if (`t${i}` !== id && nameFor(`t${i}`) === nameFor(id)) return `t${i}`;
};

describe("agent name", () => {
  test("the ticket wins over any name", () => {
    expect(nameOf(person({ ticket: "v6/04", startedAt: at(9, 5).toISOString() }))).toBe("v6/04");
  });

  test("without a ticket the name is a given name from its id, the same on every read", () => {
    const agent = person({ id: "3f2a9c1e", startedAt: at(9, 5).toISOString() });
    expect(nameOf(agent)).toBe(nameFor("3f2a9c1e"));
    expect(nameOf({ ...agent, startedAt: at(20, 0).toISOString() }, [agent, person({ id: "b" })])).toBe(nameOf(agent));
  });

  test("two unlabelled agents started in the same minute read apart", () => {
    const tribe = ["a", "b", "c"].map((id) => person({ id, startedAt: at(9, 5).toISOString() }));
    expect(new Set(tribe.map((a) => nameOf(a, tribe))).size).toBe(3);
  });

  test("two sharing a name each take their id's head, and one leaving gives the other back its name", () => {
    const one = person({ id: "aaaa1" });
    const other = person({ id: twin("aaaa1") });
    const both = [one, other];
    expect(nameOf(one, both)).toBe(`${nameFor(one.id)} · aaaa`);
    expect(nameOf(other, both)).toBe(`${nameFor(other.id)} · ${other.id.slice(0, 4)}`);
    expect(nameOf(one, [one])).toBe(nameFor(one.id));
  });

  test("a ticketed agent, or one in another workshop, is no twin", () => {
    const one = person({ id: "aaaa1" });
    const peers = [one, person({ id: twin("aaaa1"), ticket: "v6/04" }), person({ id: twin("aaaa1"), project: "aldea" })];
    expect(nameOf(one, peers)).toBe(nameFor(one.id));
  });
});

describe("avatar initials", () => {
  test("a ticketed agent's come from its ticket", () => {
    const agent = person({ ticket: "#31" });
    expect(initialsOf(agent, nameOf(agent))).toBe("31");
  });

  test("an unlabelled agent's are the first two letters of its name", () => {
    const agent = person({ id: "3f2a9c1e" });
    expect(initialsOf(agent, nameOf(agent))).toBe(nameFor("3f2a9c1e").slice(0, 2));
  });

  test("agents with different names show different initials, and twins show none", () => {
    const tribe = ["a", "b", "c", "d", "e", "f"].map((id) => person({ id }));
    const shown = tribe.map((a) => initialsOf(a, nameOf(a, tribe)));
    expect(new Set(shown).size).toBe(shown.length);
    const one = person({ id: "aaaa1" });
    const both = [one, person({ id: twin("aaaa1") })];
    expect(both.map((a) => initialsOf(a, nameOf(a, both)))).toEqual(["", ""]);
  });
});

describe("an agent's start time", () => {
  test("shows in the words, for an unlabelled agent only", () => {
    expect(startedOf(person({ startedAt: at(9, 5).toISOString() }), WORDS)).toBe("since 09:05");
    expect(startedOf(person({ ticket: "v6/04", startedAt: at(9, 5).toISOString() }), WORDS)).toBeUndefined();
    expect(startedOf(person({ startedAt: "not a date" }), WORDS)).toBeUndefined();
  });
});

describe("an agent's label outside its workshop's own view", () => {
  test("its name and where it is, so the feed and the terminal title read apart too", () => {
    const tribe = [0, 1, 2].map((s) => person({ id: `a${s}`, startedAt: new Date(2026, 0, 5, 9, 5, s).toISOString() }));
    const labels = tribe.map((a) => labelOf(a, { ...village, apprentices: tribe }));
    expect(labels[0]).toBe(`${nameFor("a0")} · fragua`);
    expect(new Set(labels).size).toBe(3);
  });

  test("outside a workshop the place is the folder name", () => {
    const camper = person({ ticket: "#9", place: "outskirts", project: "/home/me/scratch" });
    expect(labelOf(camper, { ...village, apprentices: [camper] })).toBe("#9 · scratch");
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
