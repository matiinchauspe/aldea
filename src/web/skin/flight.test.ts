import { describe, expect, test } from "bun:test";
import { flightAt, startFlight } from "./flight";

const from = { x: 0, y: 0, zoom: 1 };
const to = { x: 400, y: -200, zoom: 2 };

describe("a camera flight", () => {
  test("starts at the origin and lands exactly on the target", () => {
    const flight = startFlight(from, to, 1000);
    expect(flightAt(flight, 1000)).toEqual({ camera: from, done: false });
    expect(flightAt(flight, 1000 + flight.ms)).toEqual({ camera: to, done: true });
    expect(flightAt(flight, 99_999).done).toBe(true);
  });

  test("eases: slow out of the start, fast in the middle, slow into the end", () => {
    const flight = startFlight(from, to, 0);
    const at = (t: number) => flightAt(flight, flight.ms * t).camera.x;
    expect(at(0.1) - at(0)).toBeLessThan(at(0.6) - at(0.5));
    expect(at(1) - at(0.9)).toBeLessThan(at(0.6) - at(0.5));
    for (let t = 0.05; t <= 1; t += 0.05) expect(at(t)).toBeGreaterThanOrEqual(at(t - 0.05));
  });

  test("zoom moves by a constant ratio, not a constant difference", () => {
    const flight = startFlight({ ...from, zoom: 0.5 }, { ...to, zoom: 2 }, 0);
    expect(flightAt(flight, flight.ms / 2).camera.zoom).toBeCloseTo(1, 1);
  });

  test("a far trip takes longer than a near one, within bounds", () => {
    const near = startFlight(from, { ...from, x: 10 }, 0).ms;
    const far = startFlight(from, { ...from, x: 5000 }, 0).ms;
    expect(near).toBeLessThan(far);
    expect(near).toBeGreaterThanOrEqual(300);
    expect(far).toBeLessThanOrEqual(1000);
  });
});
