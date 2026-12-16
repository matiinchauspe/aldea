import { describe, expect, test } from "bun:test";
import { iso } from "./iso";
import { offsetLine, walkLine, pave } from "./surface";

describe("offsetLine", () => {
  test("every point sits the asked distance from a straight line", () => {
    const line: [number, number][] = [[0, 0], [10, 0], [20, 0]];
    for (const [, y] of offsetLine(line, 3)) expect(Math.abs(y)).toBeCloseTo(3);
  });

  test("opposite offsets fall on opposite sides", () => {
    const line: [number, number][] = [[0, 0], [10, 0], [20, 0]];
    expect(offsetLine(line, 3)[1]![1]).toBe(-offsetLine(line, -3)[1]![1]);
  });
});

describe("walkLine", () => {
  test("steps evenly along a straight line", () => {
    const xs: number[] = [];
    walkLine([[0, 0], [20, 0]], 5, (x) => xs.push(x));
    expect(xs).toEqual([0, 5, 10, 15]);
  });

  test("carries the remainder across a corner instead of restarting the step", () => {
    const xs: number[] = [];
    const ys: number[] = [];
    walkLine([[0, 0], [7, 0], [7, 10]], 5, (x, y) => (xs.push(x), ys.push(y)));
    expect(xs).toEqual([0, 5, 7, 7]);
    expect(ys[2]).toBeCloseTo(3);
    expect(ys[3]).toBeCloseTo(8);
  });
});

describe("pave", () => {
  const stones = (runs: number[][]) => runs.flatMap((run) => Array.from({ length: run.length / 2 }, (_, i): [number, number] => [run[i * 2]!, run[i * 2 + 1]!]));

  test("lays one stone per cell", () => {
    expect(stones(pave(0, 0, 5, 5)).length).toBe(20 * 20);
  });

  test("keeps every stone inside the rectangle it paves", () => {
    const corners = [iso(-2.5, -2.5), iso(2.5, -2.5), iso(2.5, 2.5), iso(-2.5, 2.5)];
    const xs = corners.map((c) => c[0]);
    const ys = corners.map((c) => c[1]);
    for (const [x, y] of stones(pave(-2.5, -2.5, 5, 5))) {
      expect(x).toBeGreaterThanOrEqual(Math.min(...xs));
      expect(x).toBeLessThanOrEqual(Math.max(...xs));
      expect(y).toBeGreaterThanOrEqual(Math.min(...ys));
      expect(y).toBeLessThanOrEqual(Math.max(...ys));
    }
  });

  test("is the same on every build", () => {
    expect(pave(-2.5, -2.5, 5, 5)).toEqual(pave(-2.5, -2.5, 5, 5));
  });
});
