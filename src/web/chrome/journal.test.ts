import { describe, expect, test } from "bun:test";
import type { Apprentice, Tier, Village } from "../../model/village";
import { line } from "./ActivityLog";
import { FEED_LINES, FEED_MS, JOURNAL_LENGTH, feedOf, journal as journalIn, record, shownAt, type Entry, type Shown } from "./journal";

const NOW = new Date("2026-12-14T12:00:00.000Z");
const recent = new Date(NOW.getTime() - 60_000).toISOString();

function apprentice(id: string, over: Partial<Apprentice> = {}): Apprentice {
  return {
    id,
    project: "yunque",
    place: "workshop",
    ticket: `#${id}`,
    nameplate: `#${id} · yunque`,
    facts: { ended: false, waitingForHuman: false, lastEventTs: recent },
    ...over,
  };
}

const seen = (frame: Village) => shownAt(frame, NOW);
const WORDS = { since: (time: string) => `since ${time}` };
const journal = (shown: Shown | undefined, after: Village, now: Date) => journalIn(shown, after, now, WORDS);

function village(...apprentices: Apprentice[]): Village {
  return {
    workshops: [{ project: "yunque", name: "Yunque", plot: { x: 0, y: 0 }, inForge: true, tier: "hall" }],
    apprentices,
    outskirts: { x: 0, y: 28 },
    world: 1,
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
    expect(journal(seen(before), after, NOW)).toEqual([{ kind: "arrived", who: "#2 · scratch", place: "square" }]);
  });

  test("an apprentice that gets a label walks to its workshop", () => {
    const before = village(apprentice("1", { place: "square", project: "/w", nameplate: "w" }));
    const after = village(apprentice("1"));
    expect(journal(seen(before), after, NOW)).toEqual([{ kind: "moved", who: "#1 · Yunque", place: "workshop", workshop: "Yunque" }]);
  });

  test("starting to wait and answering each get a line", () => {
    const waiting = { facts: { ended: false, waitingForHuman: true, lastEventTs: recent } };
    expect(journal(seen(village(apprentice("1"))), village(apprentice("1", waiting)), NOW)).toEqual([{ kind: "waiting", who: "#1 · Yunque" }]);
    expect(journal(seen(village(apprentice("1", waiting))), village(apprentice("1")), NOW)).toEqual([{ kind: "resumed", who: "#1 · Yunque" }]);
  });

  test("a session that ends or drops off the board leaves once", () => {
    const ended = { facts: { ended: true, waitingForHuman: false, lastEventTs: recent } };
    expect(journal(seen(village(apprentice("1"))), village(), NOW)).toEqual([{ kind: "left", who: "#1 · Yunque" }]);
    expect(journal(seen(village(apprentice("1"))), village(apprentice("1", ended)), NOW)).toEqual([{ kind: "left", who: "#1 · Yunque" }]);
    expect(journal(seen(village(apprentice("1", ended))), village(), NOW)).toEqual([]);
  });

  test("unlabelled agents of one workshop started in the same minute read apart, in English and Spanish", () => {
    const quiet = (id: string, s: number) => apprentice(id, { ticket: undefined, startedAt: new Date(2026, 11, 14, 9, 5, s).toISOString() });
    const waiting = { facts: { ended: false, waitingForHuman: true, lastEventTs: recent } };
    const before = village(quiet("1", 10), quiet("2", 20), quiet("3", 30));
    const after = village(quiet("1", 10), { ...quiet("2", 20), ...waiting }, { ...quiet("3", 30), ...waiting });
    const entries = journal(seen(before), after, NOW);
    expect(entries).toEqual([
      { kind: "waiting", who: "since 09:05:20 · Yunque" },
      { kind: "waiting", who: "since 09:05:30 · Yunque" },
    ]);
    expect(line("en", entries[0]!)).toBe("since 09:05:20 · Yunque: waiting on you ❗");
  });

  test("an unchanged frame writes nothing", () => {
    expect(journal(seen(village(apprentice("1"))), village(apprentice("1")), NOW)).toEqual([]);
  });

  test("a workshop that grows a tier levels up in the log, in English and Spanish", () => {
    const at = (tier: Tier, inForge = false, commits: number | null = tier === "cabin" ? 10 : 400): Village => ({
      ...village(),
      workshops: [
        { project: "crisol", name: "Crisol", plot: { x: 0, y: 0 }, inForge, tier, ...(commits !== null && { commits }) },
        { project: "aldea", name: "Aldea", plot: { x: 1, y: 0 }, inForge: false, tier: "cabin" },
      ],
    });
    const entries = journal(seen(at("cabin")), at("hall"), NOW);
    expect(entries).toEqual([{ kind: "levelled", workshop: "Crisol", tier: "hall" }]);
    expect(line("en", entries[0]!)).toBe("Crisol levelled up → Hall");
    expect(line("es", entries[0]!)).toBe("Crisol subió de nivel → Salón");
    expect(journal(seen(at("hall")), at("house"), NOW)).toEqual([]);
    expect(journal(seen(at("cabin", true)), at("hall", true), NOW)).toEqual([]);
    expect(journal(seen(at("cabin", false, null)), at("hall"), NOW), "a restart's first count").toEqual([]);
  });
});

describe("a stall is silence, which no new frame announces", () => {
  test("re-read on the clock tick, an apprentice gone quiet past the threshold stalls once", () => {
    const frame = village(apprentice("1"));
    const shown = shownAt(frame, NOW);
    const later = new Date(NOW.getTime() + 10 * 60_000);
    expect(journal(shown, frame, later)).toEqual([{ kind: "stalled", who: "#1 · Yunque" }]);
    expect(journal(shownAt(frame, later), frame, new Date(later.getTime() + 30_000))).toEqual([]);
  });

  test("a frame arriving after the silence crossed the threshold still reports it", () => {
    const frame = village(apprentice("1"));
    const later = new Date(NOW.getTime() + 11 * 60_000);
    expect(journal(shownAt(frame, NOW), village(apprentice("1")), later)).toEqual([{ kind: "stalled", who: "#1 · Yunque" }]);
  });
});

describe("the journal keeps the newest lines on top", () => {
  const line = (n: number): Entry => ({ kind: "arrived", who: String(n), place: "square" });

  test("fresh lines go first and the oldest fall off", () => {
    const old = record(record([], [line(1)], 0), [line(2)], 0);
    const kept = record(old, Array.from({ length: JOURNAL_LENGTH }, (_, i) => line(i + 3)), 0);
    expect(kept).toHaveLength(JOURNAL_LENGTH);
    expect(kept[0]!.entry).toEqual(line(JOURNAL_LENGTH + 2));
    expect(kept.at(-1)!.entry).toEqual(line(3));
  });

  test("each line keeps when it was written and an id no earlier line had", () => {
    const kept = record(record([], [line(1)], 1_000), [line(2), line(3)], 2_000);
    expect(kept.map((l) => l.at)).toEqual([2_000, 2_000, 1_000]);
    expect(new Set(kept.map((l) => l.id)).size).toBe(3);
  });
});

describe("the feed shows only what just happened, newest at the bottom", () => {
  const line = (n: number): Entry => ({ kind: "arrived", who: String(n), place: "square" });

  test("a line stays for a few seconds and then leaves the feed, not the history", () => {
    const log = record([], [line(1)], 10_000);
    expect(feedOf(log, 10_000).map((l) => l.entry)).toEqual([line(1)]);
    expect(feedOf(log, 10_000 + FEED_MS - 1)).toHaveLength(1);
    expect(feedOf(log, 10_000 + FEED_MS)).toEqual([]);
    expect(log).toHaveLength(1);
  });

  test("with nothing recent the feed is empty", () => {
    expect(feedOf([], 0)).toEqual([]);
  });

  test("several recent lines read oldest first, capped so a burst does not cover the map", () => {
    let log = record([], [line(1)], 0);
    log = record(log, [line(2), line(3), line(4), line(5)], 1_000);
    const feed = feedOf(log, 1_500).map((l) => l.entry);
    expect(feed).toHaveLength(FEED_LINES);
    expect(feed.at(-1)).toEqual(line(5));
  });
});
