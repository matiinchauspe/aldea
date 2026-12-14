import { describe, expect, test } from "bun:test";
import type { Apprentice } from "../../model/village";
import { advanceWalks, pruneWalks, walkAt, WALK_MS, type Seen, type Spot, type WalkState } from "./walks";

const person = (id: string): Apprentice => ({ id, project: "p", place: "workshop", nameplate: id, facts: { ended: false, waitingForHuman: false } });
const seen = (...ids: string[]) => new Map<string, Seen>(ids.map((id) => [id, { apprentice: person(id), color: "#fff", at: { x: 5, y: 6 } }]));
const SQUARE = { x: 0, y: 0 };
const GATE = { x: 20, y: 20 };
const empty: WalkState = { seen: undefined, walks: new Map() };

describe("apprentice walks", () => {
  test("the first village only seeds: nobody walks in on a page load", () => {
    expect(advanceWalks(empty, seen("a"), SQUARE, GATE, 0).walks.size).toBe(0);
  });

  test("a new session arrives at the Square and walks to its workshop", () => {
    const first = advanceWalks(empty, seen("a"), SQUARE, GATE, 0);
    const second = advanceWalks(first, seen("a", "b"), SQUARE, GATE, 100);
    const walk = second.walks.get("b")!;
    expect(walk).toMatchObject({ leaving: false, from: SQUARE, to: { x: 5, y: 6 } });
    expect(walkAt(walk, 100).at).toEqual(SQUARE);
    expect(walkAt(walk, 100 + WALK_MS / 2).at).toEqual({ x: 2.5, y: 3 });
    expect(walkAt(walk, 100 + WALK_MS).done).toBe(true);
  });

  test("a session that ended walks from its spot out along the entry road", () => {
    const first = advanceWalks(empty, seen("a", "b"), SQUARE, GATE, 0);
    const second = advanceWalks(first, seen("a"), SQUARE, GATE, 50);
    expect(second.walks.get("b")).toMatchObject({ leaving: true, from: { x: 5, y: 6 }, to: GATE });
    expect(second.walks.has("a")).toBe(false);
  });

  test("finished walks are dropped", () => {
    const first = advanceWalks(empty, seen("a"), SQUARE, GATE, 0);
    const second = advanceWalks(first, seen("a", "b"), SQUARE, GATE, 0);
    expect(pruneWalks(second.walks, WALK_MS + 1).size).toBe(0);
    expect(pruneWalks(second.walks, 1).size).toBe(1);
  });

  test("an apprentice that was waiting in the Square walks to its workshop when its label arrives", () => {
    const at = (apprentice: Apprentice, spot: Spot) => new Map<string, Seen>([[apprentice.id, { apprentice, color: "#fff", at: spot }]]);
    const waiting = { ...person("a"), place: "square" as const };
    const first = advanceWalks(empty, at(waiting, { x: 1, y: 1 }), SQUARE, GATE, 0);
    const second = advanceWalks(first, at(person("a"), { x: 5, y: 6 }), SQUARE, GATE, 10);
    expect(second.walks.get("a")).toMatchObject({ leaving: false, from: { x: 1, y: 1 }, to: { x: 5, y: 6 } });
  });

  test("a spot shifting because a neighbour left is no walk", () => {
    const first = advanceWalks(empty, seen("a"), SQUARE, GATE, 0);
    const shifted = new Map([["a", { apprentice: person("a"), color: "#fff", at: { x: 6, y: 7 } }]]);
    expect(advanceWalks(first, shifted, SQUARE, GATE, 10).walks.size).toBe(0);
  });
});
