import { describe, expect, test } from "bun:test";
import { CLOUD_MARGIN, CloudLayer, cloudAt, cloudsFor, cloudTone, cloudVeil, drawCloudBodies, drawCloudShadows, shadowOf, type Cloud } from "./clouds";
import { parseHex, type Rgb } from "./colors";
import { skyAt } from "./daylight";
import { TW } from "./iso";
import { STYLES } from "./layout";

const RADIUS = 20;
/** The middle of the island's grass ramp. */
const GRASS = "#70a046";
const clouds = cloudsFor(RADIUS);

function counting() {
  let gradients = 0;
  const alphas: number[] = [];
  const gradient = { addColorStop: (_: number, color: string) => void alphas.push(Number(/,([\d.]+)\)$/.exec(color)?.[1] ?? 1)) };
  const ctx = new Proxy({}, { get: (_, k) => (k === "createRadialGradient" ? () => (gradients++, gradient) : () => {}), set: () => true });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, gradients: () => gradients, peak: () => Math.max(0, ...alphas) };
}

type Matrix = [number, number, number, number, number, number];
type Rgba = [number, number, number, number];
interface Fill {
  inverse: Matrix;
  at: [number, number];
  radius: number;
  stops: [number, Rgba][];
}

const compose = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

function invert([a, b, c, d, e, f]: Matrix): Matrix {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

const rgbaOf = (color: string): Rgba => (/rgba\(([^)]+)\)/.exec(color)![1]!.split(",").map(Number) as Rgba);

/** Paints the radial-gradient discs drawCloudBodies puts in its layer, source-over, so a test reads the layer's pixels. */
function painter() {
  const fills: Fill[] = [];
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  let style: { at: [number, number]; radius: number; stops: [number, Rgba][] } | undefined;
  let disc: { at: [number, number]; radius: number } | undefined;
  const methods: Record<string, (...args: never[]) => unknown> = {
    save: () => void stack.push(m),
    restore: () => void (m = stack.pop() ?? m),
    setTransform: (...next: Matrix) => void (m = next),
    translate: (x: number, y: number) => void (m = compose(m, [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => void (m = compose(m, [x, 0, 0, y, 0, 0])),
    createRadialGradient: (_x0: number, _y0: number, _r0: number, x: number, y: number, radius: number) => {
      const stops: [number, Rgba][] = [];
      return { at: [x, y], radius, stops, addColorStop: (offset: number, color: string) => void stops.push([offset, rgbaOf(color)]) };
    },
    arc: (x: number, y: number, radius: number) => void (disc = { at: [x, y], radius }),
    fill: () => {
      if (style && disc) fills.push({ inverse: invert(m), at: style.at, radius: Math.min(style.radius, disc.radius), stops: [...style.stops].sort((p, q) => p[0] - q[0]) });
    },
  };
  const ctx = new Proxy({} as Record<string | symbol, unknown>, {
    get: (_, k) => (typeof k === "string" && k in methods ? methods[k] : () => {}),
    set: (_, k, v) => (k === "fillStyle" && (style = v as typeof style), true),
  });
  const colourAt = (fill: Fill, u: number): Rgba => {
    const i = fill.stops.findIndex(([offset]) => offset >= u);
    if (i <= 0) return fill.stops[Math.max(0, i)]![1];
    const [o0, c0] = fill.stops[i - 1]!;
    const [o1, c1] = fill.stops[i]!;
    const k = o1 > o0 ? (u - o0) / (o1 - o0) : 0;
    return c0.map((v, j) => v + (c1[j]! - v) * k) as Rgba;
  };
  /** Colour and coverage at a screen point: [r, g, b] unpremultiplied, and the alpha of all discs together. */
  const pixel = (x: number, y: number): Rgba => {
    let [r, g, b, a] = [0, 0, 0, 0];
    for (const fill of fills) {
      const [ia, ib, ic, id, ie, iff] = fill.inverse;
      const lx = ia * x + ic * y + ie - fill.at[0];
      const ly = ib * x + id * y + iff - fill.at[1];
      const u = Math.hypot(lx, ly) / fill.radius;
      if (u > 1) continue;
      const [cr, cg, cb, ca] = colourAt(fill, u);
      r = cr * ca + r * (1 - ca);
      g = cg * ca + g * (1 - ca);
      b = cb * ca + b * (1 - ca);
      a = ca + a * (1 - ca);
    }
    return a > 0 ? [r / a, g / a, b / a, a] : [0, 0, 0, 0];
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, pixel, painted: () => fills.length };
}

interface Pass {
  mode: string;
  alpha: number;
}

/** The screen: it only takes the layer, once per blend mode, at the alpha each pass is laid down with. */
function screen() {
  const passes: Pass[] = [];
  const props: Record<string | symbol, unknown> = { globalCompositeOperation: "source-over", globalAlpha: 1 };
  const ctx = new Proxy(props, {
    get: (target, k) =>
      k === "drawImage" ? () => void passes.push({ mode: target.globalCompositeOperation as string, alpha: target.globalAlpha as number }) : k in target ? target[k] : () => {},
    set: (target, k, v) => ((target[k] = v), true),
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, passes };
}

const lum = ([r, g, b]: readonly number[]) => 0.3 * r! + 0.59 * g! + 0.11 * b!;

/** The `color` blend: the layer's hue and saturation at the backdrop's luminosity, as the compositing spec defines it. */
function colorBlend(backdrop: Rgb, source: Rgb): Rgb {
  const d = lum(backdrop) - lum(source);
  const c = source.map((v) => v + d) as Rgb;
  const l = lum(c);
  const [lo, hi] = [Math.min(...c), Math.max(...c)];
  return c.map((v) => (lo < 0 ? l + ((v - l) * l) / (l - lo) : hi > 255 ? l + ((v - l) * (255 - l)) / (hi - l) : v)) as Rgb;
}

/** Lays one layer pixel over an opaque backdrop through every pass the screen took. */
function over(backdrop: Rgb, [r, g, b, a]: Rgba, passes: readonly Pass[]): Rgb {
  let out = backdrop;
  for (const pass of passes) {
    const k = a * pass.alpha;
    const top = pass.mode === "color" ? colorBlend(out, [r, g, b]) : ([r, g, b] as Rgb);
    out = out.map((v, i) => v + (top[i]! - v) * k) as Rgb;
  }
  return out;
}

function drawn(cloudsDrawn: readonly Cloud[], hour: number, zoom: number) {
  const p = painter();
  const s = screen();
  const layer = new CloudLayer(() => ({ width: 0, height: 0, getContext: () => p.ctx, addEventListener() {} }) as unknown as HTMLCanvasElement);
  drawCloudBodies(s.ctx, { layer, width: 1440, height: 900, world: [1, 0, 0, 1, 0, 0] }, cloudsDrawn, 0, RADIUS, skyAt(hour), zoom, () => true);
  return { ...p, passes: s.passes, cover: () => s.passes.find((pass) => pass.mode === "source-over")?.alpha ?? 0 };
}

const STEP = 8;

/**
 * One cloud alone, centred and clear of the rim, sampled on a grid as the viewer sees it: rows top
 * to bottom. Without a ground, each pixel is the veil's own colour and opacity; over a ground, it
 * is the final colour there, weighted by how much cloud covers it.
 */
function paint(cloud: Cloud, hour: number, zoom = 0.78, ground?: Rgb): Rgba[][] {
  const p = drawn([{ ...cloud, x: 0, y: 0 }], hour, zoom);
  const rows: Rgba[][] = [];
  for (let y = -cloud.altitude - cloud.height - cloud.width * 0.35; y <= -cloud.altitude + cloud.width * 0.3; y += STEP) {
    const row: Rgba[] = [];
    for (let x = -cloud.width * 0.75; x <= cloud.width * 0.75; x += STEP) {
      const px = p.pixel(x, y);
      row.push(ground ? [...over(ground, px, p.passes), px[3] * p.cover()] : [px[0], px[1], px[2], px[3] * p.cover()]);
    }
    rows.push(row);
  }
  return rows;
}

const luma = ([r, g, b]: Rgba) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function hsl([r, g, b]: Rgba): [number, number, number] {
  const [R, G, B] = [r / 255, g / 255, b / 255];
  const max = Math.max(R, G, B);
  const min = Math.min(R, G, B);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === R ? ((G - B) / d + 6) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return [h * 60, s, l];
}

/** The coverage-weighted colour of a band of rows, the way the eye averages a cloud's top or its base. */
function band(rows: Rgba[][], from: number, to: number): Rgba {
  const sum: Rgba = [0, 0, 0, 0];
  for (const row of rows.slice(Math.floor(rows.length * from), Math.ceil(rows.length * to))) {
    for (const [r, g, b, a] of row) {
      sum[0] += r * a;
      sum[1] += g * a;
      sum[2] += b * a;
      sum[3] += a;
    }
  }
  const [r, g, b, a] = sum;
  return [r / a, g / a, b / a, a];
}

/** The rows a cloud visibly covers, so a band is a share of the cloud and not of the empty box around it. */
const covered = (rows: Rgba[][]) => rows.filter((row) => row.some(([, , , a]) => a > 0.12));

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

  test("by day the underside is a soft light grey, only a little darker than the sunlit top", () => {
    const tone = cloudTone(skyAt(12));
    const sum = (c: Rgb) => c[0] + c[1] + c[2];
    expect(sum(tone.shade)).toBeLessThan(sum(tone.lit) - 30);
    expect(sum(tone.shade)).toBeGreaterThan(sum(tone.lit) - 150);
  });

  test("at dusk the top is a light peach over a cool lavender base, over the dusk-tinted grass", () => {
    const tint = parseHex(skyAt(18.6).tint);
    const grass = parseHex(GRASS).map((v, i) => (v * tint[i]!) / 255) as Rgb;
    // More than half the dark grass shows through the veil, so the cloud can only be so much lighter than it.
    const [, , grassLight] = hsl([...grass, 1]);
    for (const cloud of clouds) {
      const rows = covered(paint(cloud, 18.6, 0.78, grass));
      const [topHue, topSat, topLight] = hsl(band(rows, 0, 0.3));
      const [baseHue, baseSat, baseLight] = hsl(band(rows, 0.75, 1));
      expect(topHue).toBeGreaterThanOrEqual(15);
      expect(topHue).toBeLessThanOrEqual(42);
      expect(topSat).toBeGreaterThan(0.2);
      expect(topLight).toBeGreaterThan(grassLight + 0.18);
      expect(baseHue).toBeGreaterThanOrEqual(235);
      expect(baseHue).toBeLessThanOrEqual(290);
      expect(baseSat).toBeGreaterThan(0.06);
      expect(baseLight).toBeGreaterThan(grassLight + 0.18);
    }
  });

  test("faded at night", () => {
    expect(cloudTone(skyAt(23)).alpha).toBeLessThan(cloudTone(skyAt(12)).alpha * 0.4);
  });
});

describe("at the opening view a cloud is a luminous veil", () => {
  const MAX_COVER = 0.5;
  const CORE_LUMA_FLOOR = 205;

  test("the village shows through even its thickest part, and it still reads as a cloud", () => {
    for (const cloud of clouds) {
      const peak = Math.max(...paint(cloud, 12).flat().map(([, , , a]) => a));
      expect(peak).toBeLessThanOrEqual(MAX_COVER);
      expect(peak).toBeGreaterThan(0.3);
    }
  });

  test("no part of it is darker than a light grey, its core least of all", () => {
    for (const cloud of clouds) {
      const seen = paint(cloud, 12).flat().filter(([, , , a]) => a > 0.08);
      for (const px of seen) expect(luma(px)).toBeGreaterThan(CORE_LUMA_FLOOR);
    }
  });
});

describe("the layer the bodies settle in", () => {
  test("is made once and resized only when the view is", () => {
    let made = 0;
    let resized = 0;
    const surface = { getContext: () => painter().ctx, addEventListener() {} } as unknown as HTMLCanvasElement;
    let [width, height] = [0, 0];
    Object.defineProperties(surface, {
      width: { get: () => width, set: (v: number) => void ((width = v), resized++) },
      height: { get: () => height, set: (v: number) => void (height = v) },
    });
    const layer = new CloudLayer(() => (made++, surface));
    for (let frame = 0; frame < 120; frame++) layer.open(1440, 900);
    layer.open(1280, 800);
    expect(made).toBe(1);
    expect(resized).toBe(2);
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
    const cloud = clouds[0]!;
    const peak = (zoom: number) => Math.max(...paint(cloud, 12, zoom).flat().map(([, , , a]) => a));
    expect(peak(0.2)).toBeGreaterThan(0.3);
    expect(peak(1.4)).toBeLessThan(peak(0.78) * 0.6);
    expect(drawn(clouds, 12, 1.8).painted()).toBe(0);
  });
});
