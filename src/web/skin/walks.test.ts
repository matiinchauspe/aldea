import { describe, expect, test } from "bun:test";
import type { Apprentice } from "../../model/village";
import { FOUNTAIN_REACH } from "./plaza";
import { advanceWalks, gaitAt, HOLD, PLAZA_WAIT_MS, REST, plazaSpot, pruneWalks, walkAt, walkHeading, WALK_SPEED, type Route, type Seen, type Spot, type WalkState } from "./walks";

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

  test("a new session walks in through the gate, waits on the Square, then walks to its spot", () => {
    const first = advance(empty, seen("a"), 0);
    const walk = advance(first, seen("a", "b"), 100).walks.get("b")!;
    expect(walk.leaving).toBe(false);
    expect(walk.path[0]).toEqual(GATE);
    expect(walk.path.at(-1)).toEqual({ x: 5, y: 6 });
    expect(walkAt(walk, 100).at).toEqual(GATE);
    const reach = 100 + (walk.pause!.at / length(walk.path)) * walk.duration;
    const stop = plazaSpot("b", SQUARE);
    for (const t of [reach + 1, reach + PLAZA_WAIT_MS - 1]) {
      const here = walkAt(walk, t);
      expect(here.paused).toBe(true);
      expect(here.at.x).toBeCloseTo(stop.x, 6);
      expect(here.at.y).toBeCloseTo(stop.y, 6);
    }
    expect(walkAt(walk, reach + PLAZA_WAIT_MS + 200).paused).toBe(false);
    expect(walkAt(walk, 100 + walk.duration).done).toBe(false);
    expect(walkAt(walk, 100 + walk.duration + PLAZA_WAIT_MS).done).toBe(true);
  });

  test("an agent trained at a workshop steps out of its door to its spot, never in through the gate", () => {
    const first = advance(empty, seen("a"), 0);
    const next = seen("a", "b");
    const door = { x: 3, y: 4 };
    next.set("b", { ...next.get("b")!, door });
    const walk = advance(first, next, 100).walks.get("b")!;
    expect(walk.path[0]).toEqual(door);
    expect(walk.path.at(-1)).toEqual({ x: 5, y: 6 });
    expect(walk.pause).toBeUndefined();
    expect(walk.path).not.toContainEqual(GATE);
  });

  test("an arrival skirts the fountain, though the road graph meets at its centre", () => {
    const viaFountain: Route = (from, to) => [from, SQUARE, to];
    const first = advance(empty, seen("a"), 0, viaFountain);
    for (const id of ["b", "c", "d", "e", "f", "g"]) {
      const walk = advance(first, seen("a", id), 0, viaFountain).walks.get(id)!;
      for (let t = 0; t <= walk.duration + PLAZA_WAIT_MS; t += 20) {
        const { at } = walkAt(walk, t);
        expect(Math.hypot(at.x, at.y)).toBeGreaterThan(FOUNTAIN_REACH);
      }
    }
  });

  test("a walk follows the roads it was routed along, at a steady speed", () => {
    const corner: Route = (from, to) => [from, { x: 10, y: 0 }, to];
    const walk = advance(advance(empty, seen("a", "b"), 0), seen("a"), 0, corner).walks.get("b")!;
    const around = length(walk.path);
    expect(walk.duration).toBeCloseTo((around / WALK_SPEED) * 1000, 3);
    const leg = Math.hypot(5, 6);
    const there = walkAt(walk, walk.duration * (leg / around)).at;
    expect(there.x).toBeCloseTo(10, 6);
    expect(there.y).toBeCloseTo(0, 6);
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

  describe("waiting and resting", () => {
    const to = (dest: string, at: Spot) => new Map([["a", { apprentice: person("a"), color: "#fff", at, dest }]]);

    test("a wait begun mid-walk stops the walk where it is, so the first frame of the wait is already still", () => {
      const first = advance(empty, to("stand", { x: 0, y: 0 }), 0);
      const going = advance(first, to("g.1#0", { x: 10, y: 0 }), 0);
      const here = walkAt(going.walks.get("a")!, 1000).at;
      expect(advance(going, to(HOLD, here), 1000).walks.has("a")).toBe(false);
    });

    test("a wait begun mid-trip, away from the spot the last village saw, is no walk either", () => {
      const first = advance(empty, to("g.1#0", { x: 10, y: 0 }), 0);
      expect(advance(first, to(HOLD, { x: 11.5, y: 0.8 }), 10).walks.size).toBe(0);
    });

    test("a wait that ends walks back to the spot from where it waited", () => {
      const first = advance(empty, to(HOLD, { x: 11.5, y: 0.8 }), 0);
      expect(advance(first, to("g.1#0", { x: 10, y: 0 }), 10).walks.get("a")!.path).toEqual([{ x: 11.5, y: 0.8 }, { x: 10, y: 0 }]);
    });

    test("a wait that ends on the spot it waited at takes up the work in place, with no walk", () => {
      const first = advance(empty, to(HOLD, { x: 10, y: 0 }), 0);
      expect(advance(first, to("g.1#0", { x: 10, y: 0 }), 10).walks.size).toBe(0);
    });

    test("a stalled apprentice walks the few steps to its tree empty-handed", () => {
      const worker: Apprentice = { ...person("a"), work: { activity: "read", site: "s", n: 0 } };
      const first = advance(empty, new Map([["a", { apprentice: worker, color: "#fff", at: { x: 10, y: 0 }, dest: "s#0" }]]), 0);
      const walk = advance(first, new Map([["a", { apprentice: worker, color: "#fff", at: { x: 11, y: 1 }, dest: REST }]]), 10).walks.get("a")!;
      expect(walk.path).toEqual([{ x: 10, y: 0 }, { x: 11, y: 1 }]);
      expect(walk.trip).toBeUndefined();
    });
  });

  describe("trips", () => {
    const worker = (activity: NonNullable<Apprentice["activity"]>): Apprentice => ({ ...person("a"), work: { activity, site: "s", n: 0 } });
    const at = (apprentice: Apprentice, dest: string, spot: Spot) => new Map<string, Seen>([["a", { apprentice, color: "#fff", at: spot, dest }]]);

    test("going out to a gathering site the apprentice carries its tool, not a load", () => {
      const first = advance(empty, at(worker("read"), "stand", { x: 1, y: 1 }), 0);
      const out = advance(first, at(worker("read"), "g.1#0", { x: 9, y: 9 }), 10).walks.get("a")!;
      expect(out.trip).toEqual({ activity: "read", loaded: false });
    });

    test("coming home from a site the load rides along", () => {
      const first = advance(empty, at(worker("web"), "p.1#0", { x: 9, y: 9 }), 0);
      const back = advance(first, at(worker("web"), "stand", { x: 1, y: 1 }), 10).walks.get("a")!;
      expect(back.trip).toEqual({ activity: "web", loaded: true });
    });

    test("planks ride the way out to the scaffold and the hammer comes back alone", () => {
      const first = advance(empty, at(worker("edit"), "stand", { x: 1, y: 1 }), 0);
      const out = advance(first, at(worker("edit"), "scaffold:p#0", { x: 2, y: 2 }), 10).walks.get("a")!;
      expect(out.trip).toEqual({ activity: "edit", loaded: true });
      const back = advance(advance(first, at(worker("edit"), "scaffold:p#0", { x: 2, y: 2 }), 0), at(worker("edit"), "stand", { x: 1, y: 1 }), 10).walks.get("a")!;
      expect(back.trip).toEqual({ activity: "edit", loaded: false });
    });

    test("an apprentice turned round before it reached the site brings nothing home", () => {
      const first = advance(empty, at(worker("read"), "stand", { x: 1, y: 1 }), 0);
      const going = advance(first, at(worker("read"), "g.1#0", { x: 30, y: 30 }), 0);
      const turned = advance(going, at(worker("read"), "stand", { x: 1, y: 1 }), 100).walks.get("a")!;
      expect(turned.trip).toEqual({ activity: "read", loaded: false });
    });

    test("walking out of the village and a walk with no tool have no trip", () => {
      const first = advance(empty, seen("a", "b"), 0);
      expect(advance(first, seen("a"), 5).walks.get("b")!.trip).toBeUndefined();
    });

    test("a spot that merely shifts keeps the trip it was on", () => {
      const first = advance(empty, at(worker("read"), "stand", { x: 1, y: 1 }), 0);
      const going = advance(first, at(worker("read"), "g.1#0", { x: 9, y: 9 }), 0);
      const shifted = advance(going, at(worker("read"), "g.1#0", { x: 9, y: 10 }), 10).walks.get("a")!;
      expect(shifted.trip).toEqual({ activity: "read", loaded: false });
    });
  });

  describe("heading and gait", () => {
    const route = (path: Spot[]) => ({ apprentice: person("a"), color: "#fff", path, start: 0, duration: 10_000, leaving: false, dest: "x" });

    test("the apprentice faces where it is going on the screen", () => {
      expect(walkHeading(route([{ x: 0, y: 0 }, { x: 10, y: 10 }]), 1000)).toBe("front");
      expect(walkHeading(route([{ x: 0, y: 0 }, { x: -10, y: -10 }]), 1000)).toBe("back");
      expect(walkHeading(route([{ x: 0, y: 0 }, { x: 10, y: -10 }]), 1000)).toBe("right");
      expect(walkHeading(route([{ x: 0, y: 0 }, { x: -10, y: 10 }]), 1000)).toBe("left");
    });

    test("at the end of the walk it keeps facing the way it came in", () => {
      expect(walkHeading(route([{ x: 0, y: 0 }, { x: 10, y: -10 }]), 10_000)).toBe("right");
    });

    test("the gait advances with the distance covered", () => {
      const walk = route([{ x: 0, y: 0 }, { x: 10, y: 0 }]);
      expect(gaitAt(walk, 0)).toBe(0);
      expect(gaitAt(walk, 2000)).toBeCloseTo(2 * gaitAt(walk, 1000), 9);
    });
  });
});
