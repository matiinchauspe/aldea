import { lerp, noise, parseHex, type Rgb } from "./colors";
import type { Light, Sun } from "./daylight";
import { iso, type Pt } from "./iso";

type Ctx = CanvasRenderingContext2D;

/** Wind in tiles per second: slow enough that a cloud shadow reads as drift, not as a blink. */
const WIND: Pt = [0.34, 0.14];
/** Clouds start and end this far past the rim, where the fade has already hidden them. */
export const CLOUD_MARGIN = 24;
const CLOUD_FADE = 12;

/** One soft ball of the cloud, in pixels from the point under the cloud's base. */
export interface Puff {
  dx: number;
  dy: number;
  h: number;
  r: number;
  /** Vertical squash: low puffs are flattened into the cloud's level base. */
  flat: number;
}

export interface Cloud {
  x: number;
  y: number;
  seed: number;
  width: number;
  height: number;
  altitude: number;
  /** Back to front, so a nearer, higher puff paints over the one it hides. */
  puffs: Puff[];
}

const rand = (seed: number, k: number) => noise(seed * 13.37 + k * 1.618 + 0.5);

function puffsOf(seed: number, width: number, height: number): Puff[] {
  let k = 0;
  const r = () => rand(seed, k++);
  const depth = width * (0.26 + r() * 0.12);
  const puffs: Puff[] = [];
  const inFootprint = (reach: number): [number, number] => {
    const angle = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * reach;
    return [Math.cos(angle) * d * width * 0.5, Math.sin(angle) * d * depth * 0.5];
  };

  const base = 6 + Math.floor(r() * 3);
  for (let i = 0; i < base; i++) {
    const [dx, dy] = inFootprint(0.9);
    puffs.push({ dx, dy, h: 0, r: width * (0.18 + r() * 0.08), flat: 0.42 + r() * 0.16 });
  }
  const body = 6 + Math.floor(r() * 3);
  for (let i = 0; i < body; i++) {
    const [dx, dy] = inFootprint(0.68);
    puffs.push({ dx, dy, h: height * (0.15 + r() * 0.35), r: width * (0.17 + r() * 0.07), flat: 0.82 + r() * 0.14 });
  }
  // Real cumulus heap into one to three towers rather than one dome, which is what keeps them from reading as a blob.
  const towers = 1 + Math.floor(r() * 2.6);
  for (let t = 0; t < towers; t++) {
    const [cx, cy] = inFootprint(0.45);
    const top = height * (0.62 + r() * 0.28) * (t === 0 ? 1 : 0.75);
    const n = 5 + Math.floor(r() * 2);
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const spread = width * 0.17 * (1 - u * 0.35);
      puffs.push({
        dx: cx + (r() - 0.5) * spread * 2,
        dy: cy + (r() - 0.5) * spread * 0.5,
        h: lerp(height * 0.35, top, u),
        r: width * (0.15 + r() * 0.06) * (1 - u * 0.15),
        flat: 0.9 + r() * 0.1,
      });
    }
  }
  const wisps = 2 + Math.floor(r() * 2);
  for (let i = 0; i < wisps; i++) {
    const angle = r() * Math.PI * 2;
    puffs.push({ dx: Math.cos(angle) * width * 0.42, dy: Math.sin(angle) * depth * 0.45, h: height * 0.04, r: width * (0.15 + r() * 0.06), flat: 0.4 });
  }
  return puffs.sort((a, b) => a.h + a.dy * 0.8 - (b.h + b.dy * 0.8));
}

/** Seen from above, a real cumulus dwarfs a village: one spans several workshops, so a few fill the sky. */
export function cloudsFor(radius: number): Cloud[] {
  const count = Math.min(7, 3 + Math.floor(radius / 12));
  const reach = radius + CLOUD_MARGIN;
  return Array.from({ length: count }, (_, i): Cloud => {
    const size = 0.85 + noise(i * 2.9 + 3) * 0.85;
    const width = 560 * size;
    const height = width * (0.3 + noise(i * 6.1 + 4) * 0.22);
    return {
      x: (noise(i * 3.7 + 1) * 2 - 1) * reach,
      y: (noise(i * 5.3 + 2) * 2 - 1) * reach,
      seed: i,
      width,
      height,
      altitude: 520 + noise(i * 8.9 + 5) * 380,
      puffs: puffsOf(i, width, height),
    };
  });
}

const wrap = (v: number, lo: number, hi: number) => lo + ((((v - lo) % (hi - lo)) + (hi - lo)) % (hi - lo));

/** Where a cloud is at second `t` and how much of it shows: it fades over the rim rather than popping. */
export function cloudAt(cloud: Cloud, t: number, radius: number): { x: number; y: number; alpha: number } {
  const reach = radius + CLOUD_MARGIN;
  const x = wrap(cloud.x + WIND[0] * t, -reach, reach);
  const y = wrap(cloud.y + WIND[1] * t, -reach, reach);
  const edge = Math.min(reach - Math.abs(x), reach - Math.abs(y));
  return { x, y, alpha: Math.max(0, Math.min(1, edge / CLOUD_FADE)) };
}

/** A cloud can be wider than the view, so its whole box is sampled at a step finer than the narrowest view. */
function overlaps(seen: (p: Pt) => boolean, x0: number, y0: number, x1: number, y1: number): boolean {
  const STEP = 240;
  for (let y = y0; y < y1 + STEP; y += STEP) {
    for (let x = x0; x < x1 + STEP; x += STEP) if (seen([Math.min(x, x1), Math.min(y, y1)])) return true;
  }
  return false;
}

/** Pixels of height per tile of shadow at a sun of length 1, the scale building shadows use. */
const HEIGHT_PER_TILE = 40;
/** At dawn the true shadow would land off the island, so it is held within reach of its cloud. */
const MAX_SHADOW_TILES = 18;

export function shadowOf(cloud: Cloud, at: { x: number; y: number }, sun: Sun): { x: number; y: number } {
  const tiles = cloud.altitude / HEIGHT_PER_TILE;
  let dx = sun.dx * tiles;
  let dy = sun.dy * tiles;
  const length = Math.hypot(dx, dy);
  if (length > MAX_SHADOW_TILES) {
    dx *= MAX_SHADOW_TILES / length;
    dy *= MAX_SHADOW_TILES / length;
  }
  return { x: at.x + dx, y: at.y + dy };
}

/** The prototype's shadow strength; overlapping puffs build it up toward the core. */
const SHADOW_STRENGTH = 0.11;
const PUFF_SHADOW = 0.055;
const NOON_SUN = 0.27;

export function drawCloudShadows(ctx: Ctx, clouds: readonly Cloud[], t: number, radius: number, light: Light, lod: boolean, seen: (p: Pt) => boolean) {
  const strength = Math.min(1, light.sun.strength / NOON_SUN);
  if (strength < 0.04 || lod) return;
  for (const cloud of clouds) {
    const at = cloudAt(cloud, t, radius);
    const ground = shadowOf(cloud, at, light.sun);
    const [px, py] = iso(ground.x, ground.y);
    if (!overlaps(seen, px - cloud.width * 0.75, py - cloud.width * 0.25, px + cloud.width * 0.75, py + cloud.width * 0.25)) continue;
    const a = Math.min(SHADOW_STRENGTH, PUFF_SHADOW * strength * at.alpha);
    for (const puff of cloud.puffs) {
      if (puff.h > cloud.height * 0.6) continue;
      const r = puff.r * 1.15;
      ctx.save();
      ctx.translate(px + puff.dx, py + puff.dy);
      ctx.scale(1, 0.55);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
      g.addColorStop(0, `rgba(18,28,24,${a})`);
      g.addColorStop(0.55, `rgba(18,28,24,${a * 0.75})`);
      g.addColorStop(1, "rgba(18,28,24,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

export interface Tone {
  lit: Rgb;
  shade: Rgb;
  alpha: number;
  /** 0 with the sun high, 1 with it on the horizon, when the light comes from the side. */
  warm: number;
}

const DAY = { lit: [255, 255, 255] as Rgb, shade: [214, 220, 232] as Rgb, alpha: 0.48 };
const LOW_SUN = { lit: [255, 206, 166] as Rgb, shade: [176, 160, 250] as Rgb };
const MOONLIT = { lit: [196, 194, 192] as Rgb, shade: [104, 104, 112] as Rgb, alpha: 0.13 };

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const times = (a: Rgb, b: Rgb): Rgb => [(a[0] * b[0]) / 255, (a[1] * b[1]) / 255, (a[2] * b[2]) / 255];

/** The sun's shadow length stands in for its height: long at dawn and dusk, when the light goes warm. */
export function cloudTone(light: Light): Tone {
  const length = Math.hypot(light.sun.dx, light.sun.dy);
  const warm = light.sun.strength > 0 ? Math.max(0, Math.min(1, (length - 0.55) / 1.0)) : 1 - light.night;
  // Clouds paint after the village's hour tint, so they take only as much of it as the night has fallen.
  const dusk = mix([255, 255, 255], parseHex(light.tint), light.night);
  const lit = times(mix(mix(DAY.lit, LOW_SUN.lit, warm), MOONLIT.lit, light.night), dusk);
  const shade = times(mix(mix(DAY.shade, LOW_SUN.shade, warm), MOONLIT.shade, light.night), dusk);
  return { lit, shade, alpha: lerp(DAY.alpha, MOONLIT.alpha, light.night), warm };
}

/** Screen direction the light comes from; a fixed upper left when the sun is down. */
function towardSun(sun: Sun, warm: number): Pt {
  const [sx, sy] = iso(sun.dx, sun.dy);
  const len = Math.hypot(sx, sy);
  if (len < 1e-6) return [-0.5, -0.86];
  const x = -sx / len;
  const y = (-sy / len) * 0.4 - lerp(0.75, 0.25, warm);
  const n = Math.hypot(x, y);
  return [x / n, y / n];
}

const css = (c: Rgb, a: number) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${a.toFixed(3)})`;

/** A linear ramp to zero leaves a bright ring where it starts, which reads as a coin at close zoom; a smoothstep does not. */
function feather(g: CanvasGradient, color: Rgb, alpha: number, from: number) {
  g.addColorStop(0, css(color, alpha));
  for (let i = 0; i <= 6; i++) {
    const u = i / 6;
    g.addColorStop(from + (1 - from) * u, css(color, alpha * (1 - u * u * (3 - 2 * u))));
  }
}

/** The camera passes down through the cloud layer between these zooms, so a person looked at up close is never under one. */
const CLOUDS_FULL_ZOOM = 1;
const CLOUDS_GONE_ZOOM = 1.8;

export function cloudVeil(zoom: number): number {
  const u = Math.max(0, Math.min(1, (zoom - CLOUDS_FULL_ZOOM) / (CLOUDS_GONE_ZOOM - CLOUDS_FULL_ZOOM)));
  return 1 - u * u * (3 - 2 * u);
}

type Surface = Pick<HTMLCanvasElement, "width" | "height" | "getContext" | "addEventListener">;
type Matrix = readonly [number, number, number, number, number, number];

/**
 * One canvas the cloud bodies paint into before they reach the screen, so their overlapping puffs
 * settle into a single veil of one opacity instead of stacking into a wall. Created once and resized
 * only with the view, never per layout or per frame. It is held at CSS pixels: the bodies are soft,
 * and a second full-resolution buffer beside the ground bake is GPU memory the prototype ran out of.
 */
export class CloudLayer<S extends Surface = HTMLCanvasElement> {
  private surface: S | undefined;
  private lost = false;

  constructor(private readonly create: () => S) {}

  open(width: number, height: number): { surface: S; ctx: Ctx } | undefined {
    const surface = (this.surface ??= this.make());
    const ctx = surface.getContext("2d") as Ctx | null;
    if (!ctx || this.lost || ctx.isContextLost?.()) return undefined;
    const [w, h] = [Math.ceil(width), Math.ceil(height)];
    if (surface.width !== w || surface.height !== h) {
      surface.width = w;
      surface.height = h;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { surface, ctx };
  }

  private make(): S {
    const surface = this.create();
    surface.addEventListener("contextlost", (event) => {
      event.preventDefault();
      this.lost = true;
    });
    surface.addEventListener("contextrestored", () => {
      this.lost = false;
    });
    return surface;
  }
}

/** Within the layer the puffs are nearly opaque, which is what keeps a lit top crisp; the layer's own alpha makes the veil. */
const PUFF_ALPHA = 0.6;
const HUE_UNDER_LOW_SUN = 3;

export interface Sky {
  layer: CloudLayer;
  /** The view in CSS pixels, and the world-to-CSS-pixel transform the bodies are placed with. */
  width: number;
  height: number;
  world: Matrix;
}

/** Drawn over the whole world, roofs and people included, and under every label and plate. */
export function drawCloudBodies(ctx: Ctx, sky: Sky, clouds: readonly Cloud[], t: number, radius: number, light: Light, zoom: number, seen: (p: Pt) => boolean) {
  const veil = cloudVeil(zoom);
  const tone = cloudTone(light);
  const cover = tone.alpha * veil;
  if (cover < 0.02) return;
  const placed = clouds.flatMap((cloud) => {
    const at = cloudAt(cloud, t, radius);
    const [px, gy] = iso(at.x, at.y);
    const py = gy - cloud.altitude;
    const shown = at.alpha > 0.02 && overlaps(seen, px - cloud.width * 0.75, py - cloud.height - cloud.width * 0.3, px + cloud.width * 0.75, py + cloud.width * 0.4);
    return shown ? [{ cloud, px, py, a: PUFF_ALPHA * at.alpha }] : [];
  });
  if (placed.length === 0) return;
  const open = sky.layer.open(sky.width, sky.height);
  if (!open) return;
  const layer = open.ctx;
  layer.setTransform(...sky.world);
  const warm = tone.warm;
  const [lx, ly] = towardSun(light.sun, warm);
  for (const { cloud, px, py, a } of placed) {
    for (const puff of cloud.puffs) {
      const lift = puff.h / cloud.height;
      // A puff facing away from the sun sits in its neighbours' shade, as much as height lifts it into the light.
      const facing = (puff.dx * lx + (puff.dy - puff.h) * ly) / (cloud.width * 0.5);
      // A low sun lights the towers from the side and leaves the base in the sky's cool shade.
      const sunlit = Math.max(0.05, Math.min(1, 0.12 + lift * 0.8 + facing * (0.55 + warm * 0.35) * lerp(1, lift, warm)));
      const r = puff.r;
      layer.save();
      layer.translate(px + puff.dx, py + puff.dy - puff.h);
      layer.scale(1, puff.flat);
      // The lit cap sits sunward, so a nearer puff leaves its shaded flank as a crevice on the one behind.
      const body = layer.createRadialGradient(0, 0, 0, 0, 0, r);
      const u = Math.max(0, Math.min(1, (lift - 0.2) / 0.5));
      const under = mix(tone.shade, tone.lit, u * u * (3 - 2 * u));
      // Real cumulus are crisp on top and ragged underneath, so the low puffs feather out further.
      const edge = 0.5 + lift * 0.42;
      feather(body, under, a, edge);
      layer.fillStyle = body;
      layer.beginPath();
      layer.arc(0, 0, r, 0, Math.PI * 2);
      layer.fill();
      const ox = lx * r * 0.34;
      const oy = (ly * r * 0.34) / puff.flat;
      const cap = layer.createRadialGradient(ox, oy, 0, ox, oy, r * 0.86);
      feather(cap, tone.lit, Math.min(1, a * sunlit * 1.6), 0.2);
      layer.fillStyle = cap;
      layer.beginPath();
      layer.arc(ox, oy, r * 0.86, 0, Math.PI * 2);
      layer.fill();
      layer.restore();
    }
  }
  ctx.save();
  const hue = Math.min(1, cover * warm * HUE_UNDER_LOW_SUN);
  if (hue > 0.02) {
    // Half the village shows through the veil, and at dusk that half is olive: lending it the cloud's hue first keeps the veil peach and lavender rather than khaki.
    ctx.globalCompositeOperation = "color";
    ctx.globalAlpha = hue;
    ctx.drawImage(open.surface, 0, 0, sky.width, sky.height);
    ctx.globalCompositeOperation = "source-over";
  }
  ctx.globalAlpha = cover;
  ctx.drawImage(open.surface, 0, 0, sky.width, sky.height);
  ctx.restore();
}
