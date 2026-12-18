import { describe, expect, test } from "bun:test";
import type { SessionState } from "./sessionstate";
import type { Apprentice } from "./village";
import { agentsByUrgency, foldBatons, pullsByUrgency, sourcesOf } from "./urgency";

const agent = (id: string, over: Partial<Apprentice> = {}): Apprentice => ({
  id,
  project: "p",
  place: "workshop",
  nameplate: id,
  facts: { ended: false, waitingForHuman: false },
  ...over,
});

const pull = (number: number, checks: "pass" | "fail" | "pending" | "none", draft = false) => ({ number, checks, draft });

describe("the agents' order", () => {
  test("waiting agents come first, the longest wait at the top, and the rest keep their order", () => {
    const list = [
      agent("busy"),
      agent("recent", { waitingSince: "2026-01-05T10:30:00Z" }),
      agent("quiet"),
      agent("oldest", { waitingSince: "2026-01-05T09:00:00Z" }),
    ];
    const states: Record<string, SessionState> = { busy: "working", recent: "waiting", quiet: "stalled", oldest: "waiting" };
    expect(agentsByUrgency(list, (a) => states[a.id]!).map((a) => a.id)).toEqual(["oldest", "recent", "busy", "quiet"]);
  });

  test("a waiting agent with no wait time sorts after the ones that have it", () => {
    const list = [agent("unknown"), agent("known", { waitingSince: "2026-01-05T10:00:00Z" })];
    expect(agentsByUrgency(list, () => "waiting").map((a) => a.id)).toEqual(["known", "unknown"]);
  });
});

describe("the pull requests' order", () => {
  test("ready, then failing, then running, then the rest, each newest first", () => {
    const pulls = [pull(9, "none"), pull(8, "pending"), pull(7, "fail"), pull(6, "pass"), pull(5, "pass", true), pull(4, "pass"), pull(3, "fail")];
    expect(pullsByUrgency(pulls).map((p) => p.number)).toEqual([6, 4, 7, 3, 8, 9, 5]);
  });
});

describe("the batons", () => {
  const effort = (file: string, mtimeMs: number) => ({ file, title: file, mtimeMs });

  test("the newest stays open and the older ones fold, whatever order they arrive in", () => {
    const folded = foldBatons([effort("b", 20), effort("c", 30), effort("a", 10)]);
    expect(folded.newest?.file).toBe("c");
    expect(folded.older.map((e) => e.file)).toEqual(["b", "a"]);
  });

  test("a single baton leaves nothing folded, and none leaves nothing open", () => {
    expect(foldBatons([effort("a", 1)]).older).toEqual([]);
    expect(foldBatons([])).toEqual({ newest: undefined, older: [] });
  });
});

describe("a workshop's sources", () => {
  const WORDS = { artifacts: "Artifacts", github: "GitHub", linear: "Linear" };

  test("the short form drops the owner and the folder, and the full form keeps them", () => {
    const sources = { artifacts: "tenaza", github: "rubber-ducky/tenaza", linear: "TNZ" };
    expect(sourcesOf(sources, WORDS)).toEqual({
      short: "Artifacts · GitHub tenaza · Linear TNZ",
      full: "Artifacts .yun/artifacts/tenaza/\nGitHub rubber-ducky/tenaza\nLinear TNZ",
    });
  });

  test("a source the workshop does not use is left out", () => {
    expect(sourcesOf({ artifacts: "x" }, WORDS).short).toBe("Artifacts");
  });
});
