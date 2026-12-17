import { hash, mixHex, shade } from "./colors";

export interface Tone {
  c: string;
  s: string;
  l: string;
}

const tones = new Map<string, Tone>();
export function tone(c: string): Tone {
  let t = tones.get(c);
  if (!t) {
    t = { c, s: shade(c, 0.72), l: shade(c, 1.22) };
    tones.set(c, t);
  }
  return t;
}

export type BeardStyle = "bush" | "chops" | "braid" | "twin" | "fork" | "flow";
export type Headgear = "helm" | "bald" | "knit" | "band" | "hair";
/** Each carries a lamp; the candle's lamp is the candle itself. */
export type PitGear = "skullcap" | "pothelm" | "candle";

/** The workshop colour is not here: it is the only part the workshop decides. */
export interface Look {
  skin: string;
  skinShade: string;
  nose: string;
  beard: Tone;
  style: BeardStyle;
  /** Below the chin, in figure units. */
  len: number;
  spread: number;
  cuff: boolean;
  ring: string;
  brow: string;
  elder: boolean;
  hair: Tone;
  /** 0 bald, 1 crown, 2 long, 3 braid down the back. */
  hairStyle: 0 | 1 | 2 | 3;
  head: Headgear;
  headTone: Tone;
  /** Worn instead of `head` at a mine or quarry; absent when he keeps his own. */
  pit?: PitGear;
  pitTone: Tone;
  shirt: Tone;
  jerkin: Tone;
  pants: Tone;
  boot: string;
  bracer: string;
  w: number;
  th: number;
  leg: number;
  legW: number;
  armW: number;
  R: number;
  height: number;
}

const SKIN = ["#eab894", "#dba27e", "#c4875f", "#a06a48", "#f1caa6", "#b97c58", "#8a5a3e"];
const BEARD = ["#a8432a", "#7e3621", "#c46a2f", "#5b3a24", "#74452a", "#221915", "#3a2a1f", "#c9a35c", "#dcc283", "#4a2e1e"];
const ELDER = ["#9b978f", "#c9c5bc", "#ebe7dd", "#b0a89a", "#d8d2c4"];
const METAL = ["#e0b84a", "#d0d4d8", "#c87a45", "#a8803a"];
const BOOT = ["#2a2018", "#3a2a1c", "#4a3523", "#33261d"];
const PANTS = ["#3a322b", "#45403a", "#2f2a25", "#4a3a2c", "#3b3f45"];
const LINEN = ["#e2d6bc", "#c9b896", "#b9c2c6", "#d7c09a", "#a8b0a0", "#c8a888"];
const JERKIN = ["#5a3a24", "#7a5232", "#3e3028", "#8a6440", "#4a3a2e"];
const KNIT = ["#8a3a2e", "#3e5a6e", "#5a6a3a", "#a87a3a", "#4a4a4a", "#7a4a5a"];
const PIT: Record<PitGear, readonly string[]> = {
  skullcap: ["#6a4528", "#7d5530", "#5a3a22"],
  pothelm: ["#6d7378", "#5d6368", "#7f8488"],
  candle: ["#4a4038", "#5a3a2a", "#3d4a3a", "#6a3a2a"],
};
export const IRON = "#80868c";

const LENGTH: Record<BeardStyle, [number, number]> = {
  bush: [3, 2.5],
  chops: [2, 0],
  braid: [12, 5],
  twin: [11, 4],
  fork: [9, 4],
  flow: [14, 4],
};

/**
 * Hashing `id:k` and finishing with a murmur-style mix keeps the facets independent of each other,
 * so two ids that share a prefix do not share a beard.
 */
function unit(id: string, facet: number): number {
  let h = hash(`${id}:${facet}`);
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const pick = <T>(list: readonly T[], u: number): T => list[Math.floor(u * list.length)]!;

const cache = new Map<string, Look>();
const CACHE_LIMIT = 2000;

export function lookOf(id: string): Look {
  const cached = cache.get(id);
  if (cached) return cached;
  const u = (k: number) => unit(id, 40 + k);
  const skin = pick(SKIN, u(0));
  const elder = u(1) < 0.3;
  const beard = elder ? pick(ELDER, u(2)) : pick(BEARD, u(2));
  const style = elder ? pick(["flow", "flow", "braid", "fork"] as const, u(10)) : pick(["bush", "braid", "twin", "fork", "chops", "bush"] as const, u(10));
  const [l0, l1] = LENGTH[style];
  const head = elder ? pick(["bald", "knit", "bald", "hair"] as const, u(14)) : pick(["helm", "bald", "knit", "band", "helm", "hair"] as const, u(14));
  const pit = u(23) < 0.75 ? pick(["skullcap", "pothelm", "candle"] as const, u(24)) : undefined;
  const look: Look = {
    skin,
    skinShade: shade(skin, 0.84),
    nose: mixHex(skin, "#c2553f", 0.3),
    beard: tone(beard),
    style,
    len: l0 + u(11) * l1,
    spread: style === "bush" ? 2 + u(12) * 1.6 : 0.6 + u(12) * 1.4,
    cuff: style === "braid" || style === "twin",
    ring: pick(METAL, u(5)),
    brow: shade(beard, elder ? 1.04 : 0.78),
    elder,
    hair: tone(elder || u(3) < 0.8 ? beard : pick(BEARD, u(4))),
    hairStyle: head === "bald" ? 0 : pick([1, 2, 3] as const, u(18)),
    head,
    headTone: tone(head === "helm" ? IRON : pick(KNIT, u(15))),
    pit,
    pitTone: tone(pick(PIT[pit ?? "skullcap"], u(25))),
    shirt: tone(pick(LINEN, u(16))),
    jerkin: tone(pick(JERKIN, u(17))),
    pants: tone(pick(PANTS, u(6))),
    boot: pick(BOOT, u(7)),
    bracer: u(19) < 0.5 ? "#3e2a1a" : "#7a8086",
    w: 19 + u(20) * 3,
    th: 16.8 + u(21) * 1.2,
    leg: 9.6 + u(22) * 1.2,
    legW: 6.8,
    armW: 6,
    R: 7.6,
    height: 0.94 + u(8) * 0.12,
  };
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(id, look);
  return look;
}

/** Offsets one session's gestures from its neighbours', so a row of choppers does not swing as one. */
export function phaseOf(id: string): number {
  return unit(id, 11);
}
