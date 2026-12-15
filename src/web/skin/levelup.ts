import type { Tier, Workshop } from "../../model/village";
import { seg, solid } from "./buildings";
import { iso } from "./iso";
import type { Footprint } from "./layout";

export const LEVEL_UP_MS = 2800;

type Ctx = CanvasRenderingContext2D;

const RANK: Record<Tier, number> = { cabin: 0, house: 1, hall: 2 };

export function tiersOf(workshops: readonly Workshop[]): Map<string, Tier> {
  return new Map(workshops.map((w) => [w.project, w.tier]));
}

/**
 * Only a tier seen growing counts, so a reload or a new workshop stays quiet; a Forge member shares the
 * Forge's one building, which never grows.
 */
export function grew(before: ReadonlyMap<string, Tier>, workshops: readonly Workshop[]): Workshop[] {
  return workshops.filter((w) => {
    const was = before.get(w.project);
    return !w.inForge && was !== undefined && RANK[w.tier] > RANK[was];
  });
}

/** The beats still playing at `now`, keyed by project to their start. */
export function levelUps(before: ReadonlyMap<string, Tier> | undefined, workshops: readonly Workshop[], running: ReadonlyMap<string, number>, now: number): Map<string, number> {
  const beats = new Map([...running].filter(([, start]) => now - start < LEVEL_UP_MS));
  if (before) for (const w of grew(before, workshops)) beats.set(w.project, now);
  return beats;
}

const DUST = 18;
const PLATE_CLEAR = 30;
const DUST_LIFE = 1.2;
const unit = (i: number, salt: number) => {
  const s = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return s - Math.floor(s);
};

/** Scaffold poles and three rails up the two near walls, with dust kicked off the front, fading out over the beat. */
export function drawScaffold(ctx: Ctx, f: Footprint, age: number) {
  const left = LEVEL_UP_MS / 1000 - age;
  const { x, y, w, d } = f;
  const top = f.H + f.rh * 0.7;
  ctx.save();
  ctx.globalAlpha = Math.min(1, left * 0.9);
  for (const [px, py] of [[x - 0.3, y - 0.3], [x + w + 0.2, y - 0.3], [x - 0.3, y + d + 0.2], [x + w + 0.2, y + d + 0.2]] as const) solid(ctx, px, py, 0, 0.1, 0.1, top, "#7a5232");
  ctx.strokeStyle = "#9a6c40";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (const hh of [top * 0.33, top * 0.66, top]) {
    seg(ctx, iso(x - 0.25, y + d + 0.25, hh), iso(x + w + 0.25, y + d + 0.25, hh));
    seg(ctx, iso(x + w + 0.25, y - 0.25, hh), iso(x + w + 0.25, y + d + 0.25, hh));
  }
  ctx.stroke();
  ctx.restore();
  // The first ten burst together as the building jumps; the rest trickle out while the scaffold stands.
  for (let i = 0; i < DUST; i++) {
    const born = i < 10 ? 0 : (i - 10) * 0.2;
    const t = (age - born) / DUST_LIFE;
    if (t < 0 || t >= 1) continue;
    const [sx, sy] = iso(x + unit(i, 1) * w, y + d + 0.3, 4 + unit(i, 2) * 22 + t * 18);
    ctx.fillStyle = `rgba(222,208,184,${0.55 * (1 - t)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, 3 + t * 7, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The "▲ tier" label starts just over the nameplate and rises 26px, in screen pixels so it reads at any zoom. */
export function drawLevelUpLabel(ctx: Ctx, text: string, at: [number, number], age: number) {
  const left = LEVEL_UP_MS / 1000 - age;
  const k = 1 - left / (LEVEL_UP_MS / 1000);
  ctx.save();
  ctx.globalAlpha = Math.min(1, left);
  ctx.font = "800 14px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(40,25,10,.85)";
  ctx.strokeText(`▲ ${text}`, at[0], at[1] - PLATE_CLEAR - k * 26);
  ctx.fillStyle = "#f5c45e";
  ctx.fillText(`▲ ${text}`, at[0], at[1] - PLATE_CLEAR - k * 26);
  ctx.restore();
}
