import { hash, shade } from "./colors";

const SKIN = ["#f1c9a5", "#e0ac80", "#c68a5e", "#8d5a3b", "#f5d6b8", "#d9a07a"];
const HAIR = ["#2b1d14", "#5a3825", "#a0522d", "#d8b26a", "#1a1a1a", "#8a8a8a", "#6b2f1a"];
const SHIRT = ["#e6d8bd", "#c9b48f", "#b8c4cc", "#d8c2a0", "#a9b48e", "#c7a98a"];
const PANTS = ["#4a3f35", "#3d4450", "#5a4a3a", "#3f3a44", "#55503f"];
const HAT = ["#d9c07a", "#8a6a45", "#6f7f4a", "#a85a3a", "#5d6670"];
const BOOT = ["#2a2018", "#3a2a1c", "#4a3523"];
const STRAW = ["#d9c07a", "#c8aa68"];

/** The workshop colour is not here: it is the only part the workshop decides. */
export interface Look {
  skin: string;
  skinShade: string;
  hair: string;
  /** 0 bare, 1 bob, 2 bun, 3 long. */
  hairStyle: 0 | 1 | 2 | 3;
  beard: boolean;
  hat: boolean;
  /** 0 wide brim, 1 cap, 2 round hat with a band. */
  hatKind: 0 | 1 | 2;
  hatColor: string;
  hatShade: string;
  hatLight: string;
  shirt: string;
  shirtShade: string;
  pants: string;
  pantsShade: string;
  boot: string;
  height: number;
}

/**
 * Hashing `id:k` and finishing with a murmur-style mix keeps the facets independent of each other,
 * so two ids that share a prefix do not share a hat.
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
  const u = (facet: number) => unit(id, facet);
  const skin = pick(SKIN, u(0));
  const shirt = pick(SHIRT, u(1));
  const pants = pick(PANTS, u(2));
  const hairStyle = Math.floor(u(3) * 4) as Look["hairStyle"];
  const hatKind = Math.floor(u(4) * 3) as Look["hatKind"];
  const hatColor = hatKind === 0 ? pick(STRAW, u(5)) : pick(HAT.slice(1), u(5));
  const look: Look = {
    skin,
    skinShade: shade(skin, 0.84),
    hair: pick(HAIR, u(6)),
    hairStyle,
    beard: hairStyle === 3 || u(7) < 0.2,
    hat: u(8) < 0.7,
    hatKind,
    hatColor,
    hatShade: shade(hatColor, 0.72),
    hatLight: shade(hatColor, 1.2),
    shirt,
    shirtShade: shade(shirt, 0.8),
    pants,
    pantsShade: shade(pants, 0.68),
    boot: pick(BOOT, u(9)),
    height: 0.95 + u(10) * 0.1,
  };
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(id, look);
  return look;
}

/** Offsets one session's gestures from its neighbours', so a row of choppers does not swing as one. */
export function phaseOf(id: string): number {
  return unit(id, 11);
}
