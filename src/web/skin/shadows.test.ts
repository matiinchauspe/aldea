import { describe, expect, test } from "bun:test";
import { skyAt } from "./daylight";
import { blobShadow, boxShadow, hull, type BoxCaster } from "./shadows";

const box: BoxCaster = { kind: "box", x: 0, y: 0, w: 2, d: 1, reach: 1.5 };

describe("hull", () => {
  test("drops interior points and keeps the outline", () => {
    expect(hull([[0, 0], [4, 0], [4, 4], [0, 4], [2, 2]]).length).toBe(4);
  });
});

describe("cast shadows follow the sun", () => {
  test("a box shadow reaches further from the footprint when the sun is low", () => {
    const reach = (hour: number) => {
      const xs = boxShadow(box, skyAt(hour).sun).map((p) => p[0]);
      return Math.max(...xs) - Math.min(...xs);
    };
    expect(reach(8)).toBeGreaterThan(reach(12));
  });

  test("a box shadow covers its own footprint", () => {
    const poly = boxShadow(box, skyAt(9).sun);
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    expect(Math.min(...ys)).toBeLessThanOrEqual(0);
    expect(xs.length).toBeGreaterThanOrEqual(4);
  });

  test("the soft outer pass is longer than the core", () => {
    const sun = skyAt(9).sun;
    const length = (layer: number) => {
      const b = blobShadow({ kind: "blob", x: 1, y: 1, reach: 1, half: 3 }, sun, layer);
      return b.rx;
    };
    expect(length(1.18)).toBeGreaterThan(length(1));
  });

  test("at night there is no sun to cast from", () => {
    expect(skyAt(23).sun.strength).toBe(0);
  });
});
