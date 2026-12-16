import { describe, expect, test } from "bun:test";
import type { Apprentice, Tier, Village } from "../../model/village";
import { line } from "./ActivityLog";
import { JOURNAL_LENGTH, journal, record, type Entry } from "./journal";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const recent = new Date(NOW.getTime() - 60_000).toISOString();

function apprentice(id: string, over: Partial<Apprentice> = {}): Apprentice {
  return {
    id,
    project: "yunque",
    place: "workshop",
    nameplate: `#${id} · yunque`,
    facts: { ended: false, waitingForHuman: false, lastEventTs: recent },
    ...over,
  };
}

function village(...apprentices: Apprentice[]): Village {
  return {
    workshops: [{ project: "yunque", name: "Yunque", plot: { x: 0, y: 0 }, inForge: true, tier: "hall" }],
    apprentices,
    outskirts: { x: 0, y: 28 },
    rings: 1,
    policy: { stallMinutes: 10, contextThresholdTokens: 200_000 },
  };
}

describe("the activity journal reads what changed between two village frames", () => {
  test("the first frame is the opening, not one arrival per apprentice", () => {
    expect(journal(undefined, village(apprentice("1"), apprentice("2")), NOW)).toEqual([{ kind: "opened", count: 2 }]);
  });

  test("a new session arrives where the model placed it", () => {
    const before = village(apprentice("1"));
    const after = village(apprentice("1"), apprentice("2", { place: "square", project: "scratch", nameplate: "scratch" }));
    expect(journal(before, after, NOW)).toEqual([{ kind: "arrived", who: "scratch", place: "square" }]);
  });

  test("an apprentice that gets a label walks to its workshop", () => {
    const before = village(apprentice("1", { place: "square", project: "/w", nameplate: "w" }));
    const after = village(apprentice("1"));
    expect(journal(before, after, NOW)).toEqual([{ kind: "moved", who: "#1 · yunque", place: "workshop", workshop: "Yunque" }]);
  });

  test("starting to wait, answering and going quiet each get a line", () => {
    const waiting = { facts: { ended: false, waitingForHuman: true, lastEventTs: recent } };
    const silent = { facts: { ended: false, waitingForHuman: false, lastEventTs: "2026-12-14T11:00:00.000Z" } };
    expect(journal(village(apprentice("1")), village(apprentice("1", waiting)), NOW)).toEqual([{ kind: "waiting", who: "#1 · yunque" }]);
    expect(journal(village(apprentice("1", waiting)), village(apprentice("1")), NOW)).toEqual([{ kind: "resumed", who: "#1 · yunque" }]);
    expect(journal(village(apprentice("1")), village(apprentice("1", silent)), NOW)).toEqual([{ kind: "stalled", who: "#1 · yunque" }]);
  });

  test("a session that ends or drops off the board leaves once", () => {
    const ended = { facts: { ended: true, waitingForHuman: false, lastEventTs: recent } };
    expect(journal(village(apprentice("1")), village(), NOW)).toEqual([{ kind: "left", who: "#1 · yunque" }]);
    expect(journal(village(apprentice("1")), village(apprentice("1", ended)), NOW)).toEqual([{ kind: "left", who: "#1 · yunque" }]);
    expect(journal(village(apprentice("1", ended)), village(), NOW)).toEqual([]);
  });

  test("an unchanged frame writes nothing", () => {
    expect(journal(village(apprentice("1")), village(apprentice("1")), NOW)).toEqual([]);
  });

  test("a workshop that grows a tier levels up in the log, in English and Spanish", () => {
    const at = (tier: Tier, inForge = false, commits: number | null = tier === "cabin" ? 10 : 400): Village => ({
      ...village(),
      workshops: [
        { project: "crisol", name: "Crisol", plot: { x: 0, y: 0 }, inForge, tier, ...(commits !== null && { commits }) },
        { project: "aldea", name: "Aldea", plot: { x: 1, y: 0 }, inForge: false, tier: "cabin" },
      ],
    });
    const entries = journal(at("cabin"), at("hall"), NOW);
    expect(entries).toEqual([{ kind: "levelled", workshop: "Crisol", tier: "hall" }]);
    expect(line("en", entries[0]!)).toBe("Crisol levelled up → Hall");
    expect(line("es", entries[0]!)).toBe("Crisol subió de nivel → Salón");
    expect(journal(at("hall"), at("house"), NOW)).toEqual([]);
    expect(journal(at("cabin", true), at("hall", true), NOW)).toEqual([]);
    expect(journal(at("cabin", false, null), at("hall"), NOW), "a restart's first count").toEqual([]);
  });
});

describe("the journal keeps the newest lines on top", () => {
  test("fresh lines go first and the oldest fall off", () => {
    const line = (n: number): Entry => ({ kind: "arrived", who: String(n), place: "square" });
    const old = [line(2), line(1)];
    const kept = record(old, Array.from({ length: JOURNAL_LENGTH }, (_, i) => line(i + 3)));
    expect(kept).toHaveLength(JOURNAL_LENGTH);
    expect(kept[0]).toEqual(line(JOURNAL_LENGTH + 2));
    expect(kept.at(-1)).toEqual(line(3));
  });
});
