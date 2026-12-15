import { describe, expect, test } from "bun:test";
import { CLOUD_MARGIN, cloudAt, cloudsFor, cloudTone, cloudVeil, drawCloudBodies, drawCloudShadows, shadowOf } from "./clouds";
import { skyAt } from "./daylight";
import { TW } from "./iso";
import { STYLES } from "./layout";

const RADIUS = 20;
const clouds = cloudsFor(RADIUS);

function counting() {
  let gradients = 0;
  const alphas: number[] = [];
  const gradient = { addColorStop: (_: number, color: string) => void alphas.push(Number(/,([\d.]+)\)$/.exec(color)?.[1] ?? 1)) };
  const ctx = new Proxy({}, { get: (_, k) => (k === "createRadialGradient" ? () => (gradients++, gradient) : () => {}), set: () => true });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, gradients: () => gradients, peak: () => Math.max(0, ...alphas) };
}

describe("the clouds", () => {
  test("are the same on every call, so a reload keeps every cloud where the clock puts it", () => {
    expect(cloudsFor(RADIUS)).toEqual(clouds);
  });

  test("no two are alike, and they come at varied sizes and altitudes", () => {
    const shapes = new Set(clouds.map((c) => c.puffs.map((p) => `${p.dx.toFixed(1)},${p.dy.toFixed(1)},${p.r.toFixed(1)}`).join("|")));
    expect(shapes.size).toBe(clouds.length);
    const widths = clouds.map((c) => c.width);
    const altitudes = clouds.map((c) => c.altitude);
    expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(1.5);
    expect(Math.max(...altitudes) - Math.min(...altitudes)).toBeGreaterThan(60);
  });

  test("a few fill the sky, each spanning several workshops and floating far above the tallest roof", () => {
    const big = cloudsFor(36);
    expect(big.length).toBeLessThanOrEqual(7);
    const widest = Math.max(...Object.values(STYLES).map((s) => ((s.w + s.d) * TW) / 2));
    const tallest = Math.max(...Object.values(STYLES).map((s) => s.H + s.rh));
    for (const cloud of big) {
      expect(cloud.width).toBeGreaterThan(widest * 2);
      expect(cloud.altitude).toBeGreaterThan(tallest * 4);
    }
  });

  test("each is built from many overlapping puffs, rising from a flat base to a few towers", () => {
    for (const cloud of clouds) {
      expect(cloud.puffs.length).toBeGreaterThanOrEqual(16);
      const base = cloud.puffs.filter((p) => p.h === 0);
      const tops = cloud.puffs.filter((p) => p.h > cloud.height * 0.6);
      expect(base.length).toBeGreaterThanOrEqual(5);
      expect(tops.length).toBeGreaterThanOrEqual(2);
      for (const p of base) expect(p.flat).toBeLessThan(0.75);
    }
  });

  test("drift with the clock and never leave the island's neighbourhood", () => {
    const cloud = clouds[1]!;
    const early = cloudAt(cloud, 100, RADIUS);
    const later = cloudAt(cloud, 130, RADIUS);
    expect(Math.hypot(later.x - early.x, later.y - early.y)).toBeGreaterThan(5);
    for (let t = 0; t < 4000; t += 37) {
      const at = cloudAt(cloud, t, RADIUS);
      expect(Math.abs(at.x)).toBeLessThanOrEqual(RADIUS + CLOUD_MARGIN);
      expect(Math.abs(at.y)).toBeLessThanOrEqual(RADIUS + CLOUD_MARGIN);
    }
  });

  test("fade over the rim instead of popping", () => {
    for (const cloud of clouds) {
      let jump = 0;
      let last = cloudAt(cloud, 0, RADIUS).alpha;
      for (let t = 0.5; t < 3000; t += 0.5) {
        const a = cloudAt(cloud, t, RADIUS).alpha;
        jump = Math.max(jump, Math.abs(a - last));
        last = a;
      }
      expect(jump).toBeLessThan(0.15);
    }
  });
});

describe("a cloud's shadow", () => {
  const sun = skyAt(10).sun;

  test("falls away from the sun, further for a higher cloud", () => {
    const [low, high] = [...clouds].sort((a, b) => a.altitude - b.altitude).filter((_, i, all) => i === 0 || i === all.length - 1);
    const at = { x: 0, y: 0, alpha: 1 };
    const near = shadowOf(low!, at, sun);
    const far = shadowOf(high!, at, sun);
    expect(Math.sign(near.x)).toBe(Math.sign(sun.dx));
    expect(Math.sign(near.y)).toBe(Math.sign(sun.dy));
    expect(Math.hypot(far.x, far.y)).toBeGreaterThan(Math.hypot(near.x, near.y));
  });

  test("by mid-morning even the lowest cloud's shadow lands a couple of workshops away", () => {
    const lowest = [...clouds].sort((a, b) => a.altitude - b.altitude)[0]!;
    const s = shadowOf(lowest, { x: 0, y: 0 }, sun);
    expect(Math.hypot(s.x, s.y)).toBeGreaterThan(8);
  });

  test("drifts with its cloud", () => {
    const cloud = clouds[2]!;
    const offsets = [200, 230, 260].map((t) => {
      const at = cloudAt(cloud, t, RADIUS);
      const s = shadowOf(cloud, at, sun);
      return [s.x - at.x, s.y - at.y].map((v) => v.toFixed(6)).join();
    });
    expect(new Set(offsets).size).toBe(1);
  });

  test("is as soft as the prototype's, and gone at night and at far zoom", () => {
    const draw = (hour: number, lod: boolean) => {
      const c = counting();
      drawCloudShadows(c.ctx, clouds, 500, RADIUS, skyAt(hour), lod, () => true);
      return c;
    };
    const noon = draw(12, false);
    expect(noon.gradients()).toBeGreaterThan(0);
    expect(noon.peak()).toBeLessThanOrEqual(0.11);
    expect(draw(12, true).gradients()).toBe(0);
    expect(draw(23, false).gradients()).toBe(0);
  });
});

describe("a cloud's colour follows the hour", () => {
  const warmth = (hour: number) => {
    const [r, , b] = cloudTone(skyAt(hour)).lit;
    return r - b;
  };

  test("warm at dawn and dusk, white by day", () => {
    expect(warmth(7)).toBeGreaterThan(warmth(12) + 12);
    expect(warmth(18.8)).toBeGreaterThan(warmth(12) + 12);
  });

  test("a shaded base is darker than a sunlit top", () => {
    const tone = cloudTone(skyAt(12));
    expect(tone.shade.reduce((a, b) => a + b)).toBeLessThan(tone.lit.reduce((a, b) => a + b) - 250);
  });

  test("at dusk only the sunlit side turns warm; the shaded side stays cool under the sky's tint", () => {
    const light = skyAt(18.6);
    const tint = parseInt(light.tint.slice(1), 16);
    const [r, , b] = cloudTone(light).shade;
    expect(b * (tint & 0xff)).toBeGreaterThan(r * (tint >> 16) * 1.2);
  });

  test("faded at night", () => {
    expect(cloudTone(skyAt(23)).alpha).toBeLessThan(cloudTone(skyAt(12)).alpha * 0.4);
  });
});

describe("the camera drops below the cloud layer as it zooms in", () => {
  test("full at far zoom and at the opening view, half by mid zoom, gone by close zoom", () => {
    expect(cloudVeil(0.15)).toBe(1);
    expect(cloudVeil(1)).toBe(1);
    expect(cloudVeil(1.4)).toBeCloseTo(0.5, 2);
    expect(cloudVeil(1.8)).toBe(0);
    expect(cloudVeil(3)).toBe(0);
  });

  test("fades without a step", () => {
    let last = cloudVeil(0.8);
    for (let zoom = 0.81; zoom <= 1.9; zoom += 0.01) {
      const v = cloudVeil(zoom);
      expect(v).toBeLessThanOrEqual(last);
      expect(last - v).toBeLessThan(0.03);
      last = v;
    }
  });

  test("the bodies follow it", () => {
    const draw = (zoom: number) => {
      const c = counting();
      drawCloudBodies(c.ctx, clouds, 500, RADIUS, skyAt(12), zoom, () => true);
      return c;
    };
    expect(draw(0.2).gradients()).toBeGreaterThan(0);
    expect(draw(1.4).peak()).toBeLessThan(draw(0.78).peak() * 0.6);
    expect(draw(1.8).gradients()).toBe(0);
  });
});
