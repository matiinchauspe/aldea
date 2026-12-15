export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Lower ranks claim the spot first. The Forge's plaque is a fixture that cannot move, so it is placed
 * before anything else; a waiting apprentice's plate goes next and slides clear of it rather than lose its place.
 */
export const RANK = { plaque: 0, waiting: 1, workshop: 2, cluster: 3, tag: 4 } as const;

export interface Plate {
  rank: number;
  box: Box;
  /** A plate that may slide up to the next free spot instead of being dropped. */
  slides: boolean;
  draw(dy: number): void;
}

export interface Placed<P extends Plate = Plate> {
  plate: P;
  dy: number;
}

const GAP = 3;
const SLIDES = 6;

export function overlap(a: Box, b: Box, gap = 0): boolean {
  return a.left < b.left + b.width + gap && b.left < a.left + a.width + gap && a.top < b.top + b.height + gap && b.top < a.top + a.height + gap;
}

const moved = (box: Box, dy: number): Box => ({ ...box, top: box.top + dy });

/** Plates never stack: each claims its spot in rank order, and one that cannot have it slides clear or yields. */
export function arrange<P extends Plate>(plates: readonly P[]): Placed<P>[] {
  const placed: Placed<P>[] = [];
  const ordered = plates.map((plate, i) => ({ plate, i })).sort((a, b) => a.plate.rank - b.plate.rank || a.i - b.i);
  for (const { plate } of ordered) {
    let dy = 0;
    for (let step = 0; step <= SLIDES; step++) {
      const clash = placed.find((p) => overlap(moved(plate.box, dy), moved(p.plate.box, p.dy), GAP));
      if (!clash) {
        placed.push({ plate, dy });
        break;
      }
      if (!plate.slides || step === SLIDES) {
        if (plate.rank === RANK.waiting) placed.push({ plate, dy: 0 });
        break;
      }
      dy = clash.plate.box.top + clash.dy - GAP - (plate.box.top + plate.box.height);
    }
  }
  return placed;
}
