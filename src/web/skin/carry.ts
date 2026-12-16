import type { Work } from "../../model/gathering";
import type { Apprentice, Village, Workshop } from "../../model/village";
import { campsOf, dropOf } from "./camps";
import { hash } from "./colors";
import type { CarryPhase } from "./pose";
import type { Spot } from "./roads";
import { legBetween, sitesOf, workSpot } from "./sites";
import { GAIT_PER_TILE, walkAt, type Track } from "./walks";

export const GATHER_MS = 3500;
export const LEG_MS = 2000;
const DROP_MS = 600;
/** Each apprentice gathers a little longer or shorter, so a crowd at one site does not carry in step. */
const SPREAD_MS = 1800;

const gatherOf = (id: string) => GATHER_MS + (hash(id) % SPREAD_MS);
export const cycleOf = (id: string) => gatherOf(id) + 2 * LEG_MS + DROP_MS;

export interface Loop {
  out: Spot[];
  back: Spot[];
}

const loops = new WeakMap<object, Map<string, Loop | undefined>>();

export function loopOf(village: Village, work: Work, workshop: Workshop | undefined): Loop | undefined {
  const camps = campsOf(village);
  const camp = camps.get(work.site);
  if (!camp) return undefined;
  let byWork = loops.get(camps);
  if (!byWork) loops.set(camps, (byWork = new Map()));
  const key = `${work.site}#${work.n}`;
  if (byWork.has(key)) return byWork.get(key);
  const spot = workSpot(work, workshop, village);
  const site = sitesOf(village).get(work.site);
  const drop = dropOf(camp, work.n);
  const out = spot ? [spot, ...(site ? legBetween(site, spot, drop) : []), drop] : undefined;
  const loop = out && { out, back: [...out].reverse() };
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

const lengthOf = (path: readonly Spot[]) => path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y), 0);

export function carryAt(loop: Loop, since: number, id: string, now: number): Carry {
  const cycle = cycleOf(id);
  const gather = gatherOf(id);
  const e = (((now - since) % cycle) + cycle) % cycle;
  const track = (path: Spot[], from: number): Track => ({ path, start: now - (e - from), duration: LEG_MS });
  const leg = (path: Spot[], from: number, phase: CarryPhase): Carry => {
    const t = track(path, from);
    return { at: walkAt(t, now).at, phase, track: t, gait: Math.min(1, (e - from) / LEG_MS) * lengthOf(path) * GAIT_PER_TILE };
  };
  if (e < gather) return { at: loop.out[0]!, phase: "gather", track: track(loop.out, gather), gait: 0 };
  if (e < gather + LEG_MS) return leg(loop.out, gather, "out");
  if (e < gather + LEG_MS + DROP_MS) return { at: loop.out.at(-1)!, phase: "drop", track: track(loop.out, gather), gait: 0 };
  return leg(loop.back, gather + LEG_MS + DROP_MS, "back");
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
  if (!clock) clock = { key, at: now - (hash(apprentice.id) % cycleOf(apprentice.id)) };
  else if (clock.key !== key) clock = { key, at: now };
  if (clocks.size > 4096) clocks.clear();
  clocks.set(apprentice.id, clock);
  return carryAt(loop, clock.at, apprentice.id, now);
}
