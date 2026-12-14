import { describe, expect, test } from "bun:test";
import type { Apprentice } from "../../model/village";
import { advanceWalks, pruneWalks, walkAt, WALK_SPEED, type Route, type Seen, type Spot, type WalkState } from "./walks";

const person = (id: string): Apprentice => ({ id, project: "p", place: "workshop", nameplate: id, facts: { ended: false, waitingForHuman: false } });
const seen = (...ids: string[]) => new Map<string, Seen>(ids.map((id) => [id, { apprentice: person(id), color: "#fff", at: { x: 5, y: 6 }, dest: "stand" }]));
const SQUARE = { x: 0, y: 0 };
const GATE = { x: 20, y: 20 };
const empty: WalkState = { seen: undefined, walks: new Map() };
const straight: Route = (from, to) => [from, to];
const advance = (state: WalkState, next: Map<string, Seen>, now: number, route: Route = straight) => advanceWalks(state, next, SQUARE, GATE, now, route);
const length = (path: Spot[]) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y), 0);

describe("apprentice walks", () => {
  test("the first village only seeds: nobody walks in on a page load", () => {
    expect(advance(empty, seen("a"), 0).walks.size).toBe(0);
  });

  test("a new session arrives at the Square and walks to its spot", () => {
    const first = advance(empty, seen("a"), 0);
    const walk = advance(first, seen("a", "b"), 100).walks.get("b")!;
    expect(walk).toMatchObject({ leaving: false, path: [SQUARE, { x: 5, y: 6 }] });
    expect(walkAt(walk, 100).at).toEqual(SQUARE);
    expect(walkAt(walk, 100 + walk.duration / 2).at).toEqual({ x: 2.5, y: 3 });
    expect(walkAt(walk, 100 + walk.duration).done).toBe(true);
  });

  test("a walk follows the roads it was routed along, at a steady speed", () => {
    const corner: Route = (from, to) => [from, { x: 10, y: 0 }, to];
    const walk = advance(advance(empty, seen("a"), 0), seen("a", "b"), 0, corner).walks.get("b")!;
    const around = length(walk.path);
    expect(walk.duration).toBeCloseTo((around / WALK_SPEED) * 1000, 3);
    const quarter = walkAt(walk, walk.duration * (10 / around)).at;
    expect(quarter.x).toBeCloseTo(10, 6);
    expect(quarter.y).toBeCloseTo(0, 6);
  });

  test("a session that ended walks from its spot out along the entry road", () => {
    const first = advance(empty, seen("a", "b"), 0);
    const second = advance(first, seen("a"), 50);
    expect(second.walks.get("b")).toMatchObject({ leaving: true, path: [{ x: 5, y: 6 }, GATE] });
    expect(second.walks.has("a")).toBe(false);
  });

  test("finished walks are dropped", () => {
    const first = advance(empty, seen("a"), 0);
    const second = advance(first, seen("a", "b"), 0);
    expect(pruneWalks(second.walks, 60_000).size).toBe(0);
    expect(pruneWalks(second.walks, 1).size).toBe(1);
  });

  test("an apprentice that was waiting in the Square walks to its workshop when its label arrives", () => {
    const at = (apprentice: Apprentice, spot: Spot) => new Map<string, Seen>([[apprentice.id, { apprentice, color: "#fff", at: spot, dest: "stand" }]]);
    const waiting = { ...person("a"), place: "square" as const };
    const first = advance(empty, at(waiting, { x: 1, y: 1 }), 0);
    const second = advance(first, at(person("a"), { x: 5, y: 6 }), 10);
    expect(second.walks.get("a")!.path).toEqual([{ x: 1, y: 1 }, { x: 5, y: 6 }]);
  });

  test("a spot shifting because a neighbour left is no walk", () => {
    const first = advance(empty, seen("a"), 0);
    const shifted = new Map([["a", { apprentice: person("a"), color: "#fff", at: { x: 6, y: 7 }, dest: "stand" }]]);
    expect(advance(first, shifted, 10).walks.size).toBe(0);
  });

  test("an apprentice whose tool does not change stays where it is: no walk starts on a later village", () => {
    const working = (at: Spot) => new Map([["a", { apprentice: person("a"), color: "#fff", at, dest: "1.2#0" }]]);
    const first = advance(empty, working({ x: 8, y: 9 }), 0);
    const later = advance(advance(first, working({ x: 8, y: 9 }), 60_000), working({ x: 8, y: 9 }), 120_000);
    expect(later.walks.size).toBe(0);
  });

  test("a change of destination walks from where the apprentice stands to the new spot", () => {
    const to = (dest: string, at: Spot) => new Map([["a", { apprentice: person("a"), color: "#fff", at, dest }]]);
    const first = advance(empty, to("stand", { x: 5, y: 6 }), 0);
    const second = advance(first, to("1.2#0", { x: 8, y: 9 }), 10);
    expect(second.walks.get("a")!.path).toEqual([{ x: 5, y: 6 }, { x: 8, y: 9 }]);
  });

  test("a new destination mid-walk starts from where the apprentice has got to", () => {
    const to = (dest: string, at: Spot) => new Map([["a", { apprentice: person("a"), color: "#fff", at, dest }]]);
    const first = advance(empty, to("stand", { x: 0, y: 10 }), 0);
    const second = advance(first, to("a#0", { x: 10, y: 10 }), 0);
    const halfway = walkAt(second.walks.get("a")!, second.walks.get("a")!.duration / 2).at;
    const third = advance(second, to("b#0", { x: 0, y: 20 }), second.walks.get("a")!.duration / 2);
    expect(third.walks.get("a")!.path[0]).toEqual(halfway);
  });
});
