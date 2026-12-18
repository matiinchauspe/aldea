import { afterEach, describe, expect, test } from "bun:test";
import type { Board } from "../model/board";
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

  test("are fetched at once when the set of resolved repos changes", async () => {
    let beta = "me/beta";
    const { world: w, asked } = await world(async (_snapshot, project) => (project === "beta" ? beta : `me/${project}`));
    beta = "me/gamma";
    await w.recount();
    expect(asked.sort()).toEqual(["me/alpha", "me/gamma"]);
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
});
