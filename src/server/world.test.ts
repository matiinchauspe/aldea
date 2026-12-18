import { afterEach, describe, expect, test } from "bun:test";
import type { Board } from "../model/board";
import { grew, tiersOf } from "../web/skin/levelup";
import { createWorld, type VillageMessage, type WorldOptions } from "./world";

const stops: (() => void)[] = [];
afterEach(() => {
  while (stops.length) stops.pop()!();
});

const board: Board = {
  sessions: [
    { id: "a", project: "alpha", lastEventTs: "2026-12-14T10:00:00.000Z" },
    { id: "b", project: "beta", lastEventTs: "2026-12-14T10:00:00.000Z" },
  ],
};

async function world(resolve: WorldOptions["resolveRepo"], options: Partial<WorldOptions> = {}) {
  const asked: string[] = [];
  const messages: VillageMessage[] = [];
  let clock = 0;
  const created = createWorld({
    pollMs: 1_000_000_000,
    now: () => clock,
    commitCount: async (repo) => (asked.push(repo), 1500),
    resolveRepo: resolve,
    onChange: (message) => messages.push(message),
    ...options,
  });
  stops.push(created.stop);
  created.setBoard(board);
  await created.recount();
  asked.length = 0;
  messages.length = 0;
  const tier = (project: string) => created.snapshot()?.village.workshops.find((w) => w.project === project)?.tier;
  return { world: created, asked, messages, tier, advance: (ms: number) => void (clock += ms) };
}

describe("the commit counts", () => {
  test("are not fetched again within their ttl, and are once it has passed", async () => {
    const { world: w, asked, advance } = await world(async (_snapshot, project) => `me/${project}`, { commitTtlMs: 600_000 });
    await w.recount();
    advance(599_999);
    await w.recount();
    expect(asked).toEqual([]);
    advance(1);
    await w.recount();
    expect(asked.sort()).toEqual(["me/alpha", "me/beta"]);
  });

  test("a repo that joins the set is fetched at once, and the ones already counted are not", async () => {
    let beta = "me/beta";
    const { world: w, asked } = await world(async (_snapshot, project) => (project === "beta" ? beta : `me/${project}`));
    beta = "me/gamma";
    await w.recount();
    expect(asked).toEqual(["me/gamma"]);
  });

  test("a recount asked for while one runs runs once more after it", async () => {
    const gates: (() => void)[] = [];
    let held = false;
    let resolves = 0;
    const { world: w } = await world(async (_snapshot, project) => {
      resolves++;
      if (held) await new Promise<void>((open) => gates.push(open));
      return `me/${project}`;
    });
    resolves = 0;
    held = true;
    const first = w.recount();
    const second = w.recount();
    const third = w.recount();
    held = false;
    for (const open of gates) open();
    await Promise.all([first, second, third]);
    expect(resolves).toBe(4);
  });

  test("a poll that resolves the same repos in another order does not rebuild", async () => {
    let flip = false;
    const { world: w, messages } = await world(async (_snapshot, project) => {
      await Bun.sleep((project === "alpha") === flip ? 1 : 15);
      return `me/${project}`;
    });
    flip = true;
    await w.recount();
    expect(messages).toEqual([]);
  });
});

describe("a workshop's resolved repo", () => {
  test("a resolve that throws keeps the previous repo, and only a clean none removes it", async () => {
    let answer: () => Promise<string | undefined> = async () => "me/alpha";
    const { world: w, tier } = await world((_snapshot, project) => (project === "alpha" ? answer() : Promise.resolve(undefined)));
    expect(tier("alpha")).toBe("hall");
    answer = async () => {
      throw new Error("git: index.lock exists");
    };
    await w.recount();
    expect(tier("alpha")).toBe("hall");
    answer = async () => undefined;
    await w.recount();
    expect(tier("alpha")).toBe("cabin");
  });

  test("a Tenaza outage keeps every repo, so reconnecting changes no building", async () => {
    const { world: w, asked, advance } = await world(async (_snapshot, project) => `me/${project}`, { commitTtlMs: 1000 });
    const before = w.snapshot()!.village.workshops;
    w.setDown();
    advance(1000);
    await w.recount();
    expect(asked.sort()).toEqual(["me/alpha", "me/beta"]);
    w.setBoard(board);
    const after = w.snapshot()!.village.workshops;
    expect(tiersOf(after)).toEqual(tiersOf(before));
    expect(grew(tiersOf(before), after)).toEqual([]);
  });
});
