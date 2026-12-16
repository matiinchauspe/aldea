import { MARKET_SPOTS, type Work } from "../../model/gathering";
import { MARKET } from "../../model/pockets";
import type { Apprentice, Village, Workshop } from "../../model/village";
import { campsOf, dropOf } from "./camps";
import { hash } from "./colors";
import type { CarryPhase } from "./pose";
import type { Spot } from "./roads";
import { legBetween, routeOf, sitesOf, workSpot } from "./sites";
import { GAIT_PER_TILE, skirtFountain, WALK_SPEED, walkAt, type Track } from "./walks";

export const GATHER_MS = 3500;
export const LEG_MS = 2000;
const DROP_MS = 600;
/** Each apprentice gathers a little longer or shorter, so a crowd at one site does not carry in step. */
const SPREAD_MS = 1800;

const gatherOf = (id: string) => GATHER_MS + (hash(id) % SPREAD_MS);
export const cycleOf = (id: string, legMs = LEG_MS) => gatherOf(id) + 2 * legMs + DROP_MS;

export interface Loop {
  out: Spot[];
  back: Spot[];
  /** A gold trip crosses the outskirts at walking pace; a camp is a short hop, so it keeps the fixed leg. */
  legMs: number;
}

/** The road graph runs through the Market's own node, which sits under its label: a carrier cuts the corner instead. */
const LABEL_CLEAR = 1.3;
const SQUARE: Spot = { x: 0, y: 0 };

const lengthOf = (path: readonly Spot[]) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y), 0);

function goldLoop(village: Village, work: Work, spot: Spot): Loop {
  const drop = MARKET_SPOTS[work.n % MARKET_SPOTS.length]!;
  const road = skirtFountain(routeOf(village)(spot, drop), SQUARE);
  const out = road.filter((p, i) => i === 0 || i === road.length - 1 || Math.hypot(p.x - MARKET.x, p.y - MARKET.y) >= LABEL_CLEAR);
  return { out, back: [...out].reverse(), legMs: Math.max(LEG_MS, (lengthOf(out) / WALK_SPEED) * 1000) };
}

const loops = new WeakMap<object, Map<string, Loop | undefined>>();

export function loopOf(village: Village, work: Work, workshop: Workshop | undefined): Loop | undefined {
  const sites = sitesOf(village);
  const site = sites.get(work.site);
  const camp = campsOf(village).get(work.site);
  if (!camp && site?.pocket.kind !== "gold") return undefined;
  let byWork = loops.get(sites);
  if (!byWork) loops.set(sites, (byWork = new Map()));
  const key = `${work.site}#${work.n}`;
  if (byWork.has(key)) return byWork.get(key);
  const spot = workSpot(work, workshop, village);
  let loop: Loop | undefined;
  if (spot && camp) {
    const drop = dropOf(camp, work.n);
    const out = [spot, ...(site ? legBetween(site, spot, drop) : []), drop];
    loop = { out, back: [...out].reverse(), legMs: LEG_MS };
  } else if (spot) loop = goldLoop(village, work, spot);
  byWork.set(key, loop);
  return loop;
}

export interface Carry {
  at: Spot;
  phase: CarryPhase;
  /** The leg the apprentice is on, for its heading; a gather or a drop keeps the leg it just finished. */
  track: Track;
  gait: number;
}

export function carryAt(loop: Loop, since: number, id: string, now: number): Carry {
  const { legMs } = loop;
  const cycle = cycleOf(id, legMs);
  const gather = gatherOf(id);
  const e = (((now - since) % cycle) + cycle) % cycle;
  const track = (path: Spot[], from: number): Track => ({ path, start: now - (e - from), duration: legMs });
  const leg = (path: Spot[], from: number, phase: CarryPhase): Carry => {
    const t = track(path, from);
    return { at: walkAt(t, now).at, phase, track: t, gait: Math.min(1, (e - from) / legMs) * lengthOf(path) * GAIT_PER_TILE };
  };
  if (e < gather) return { at: loop.out[0]!, phase: "gather", track: track(loop.out, gather), gait: 0 };
  if (e < gather + legMs) return leg(loop.out, gather, "out");
  if (e < gather + legMs + DROP_MS) return { at: loop.out.at(-1)!, phase: "drop", track: track(loop.out, gather), gait: 0 };
  return leg(loop.back, gather + legMs + DROP_MS, "back");
}

const WALKING = "\0walk";
/** Only apprentices at work are held, so clearing a crowd costs one fresh start each. */
const clocks = new Map<string, { key: string; at: number }>();

/**
 * A walk resets the cycle, so an apprentice that just arrived gathers first. One met without a
 * history, as after a reload, starts part-way through, so a crowd is not in step.
 */
export function carryFor(input: { village: Village; apprentice: Apprentice; workshop: Workshop | undefined; working: boolean; walking: boolean; now: number }): Carry | undefined {
  const { apprentice, now } = input;
  if (input.walking) {
    clocks.set(apprentice.id, { key: WALKING, at: now });
    return undefined;
  }
  const work = apprentice.work;
  if (!work || !input.working) {
    clocks.delete(apprentice.id);
    return undefined;
  }
  const loop = loopOf(input.village, work, input.workshop);
  if (!loop) return undefined;
  const key = `${work.site}#${work.n}`;
  let clock = clocks.get(apprentice.id);
  if (!clock) clock = { key, at: now - (hash(apprentice.id) % cycleOf(apprentice.id, loop.legMs)) };
  else if (clock.key !== key) clock = { key, at: now };
  if (clocks.size > 4096) clocks.clear();
  clocks.set(apprentice.id, clock);
  return carryAt(loop, clock.at, apprentice.id, now);
}

/** Read-only: unlike the function above, never starts or resets the clock. */
export function carriedAt(village: Village, apprentice: Apprentice, workshop: Workshop | undefined, now: number): Spot | undefined {
  const work = apprentice.work;
  const clock = clocks.get(apprentice.id);
  if (!work || !clock || clock.key !== `${work.site}#${work.n}`) return undefined;
  const loop = loopOf(village, work, workshop);
  return loop && carryAt(loop, clock.at, apprentice.id, now).at;
}
