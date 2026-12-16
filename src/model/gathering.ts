import type { Activity } from "./activity";
import { doorOf, EXTRA_OF, extraSite, MARKET, pocketById, pocketsFor, SITES_OF, spotOf } from "./pockets";
import type { Plot } from "./rings";

export interface Work {
  activity: Activity;
  site: string;
  n: number;
  /** Absent at a scaffold: only the skin knows the building it stands against. */
  at?: Plot;
}

export type SpotBook = Record<string, { site: string; n: number }>;

export interface Worker {
  id: string;
  project: string;
  activity: Activity;
  door: Plot;
}

const MARKET_SITE = "market";

/**
 * Hand-placed rather than rung around MARKET: rings put people on the Market label, which sits just
 * below that point on screen. Few, so a busy hour does not bury the Square in carts.
 */
export const MARKET_SPOTS: Plot[] = (
  [
    [4.8, -1.0],
    [3.5, -1.0],
    [6.1, -1.0],
    [4.15, -2.7],
    [5.45, -2.7],
    [6.75, -2.7],
  ] as const
).map(([across, up]) => ({ x: MARKET.x + (across - 4.8 + up) / 2, y: MARKET.y + (up - across + 4.8) / 2 }));

function siteFits(site: string, worker: Worker, rings: number): boolean {
  switch (worker.activity) {
    case "edit":
      return site === `scaffold:${worker.project}`;
    case "git":
      return site === MARKET_SITE;
    default: {
      const kind = pocketById(site, rings)?.kind;
      return kind !== undefined && SITES_OF[worker.activity]!.includes(kind);
    }
  }
}

export function centerOf(site: string, rings: number): Plot | undefined {
  if (site === MARKET_SITE) return MARKET;
  if (site.startsWith("scaffold:")) return undefined;
  return pocketById(site, rings)?.at;
}

function capacityOf(site: string, rings: number): number {
  if (site === MARKET_SITE) return MARKET_SPOTS.length;
  return pocketById(site, rings)?.spots ?? Infinity;
}

function openExtra(kind: NonNullable<(typeof EXTRA_OF)[Activity]>, rings: number, lowestFree: (site: string) => number): string {
  for (let k = 0; ; k++) {
    const extra = extraSite(kind, k, rings);
    if (lowestFree(extra.id) < extra.spots) return extra.id;
  }
}

/**
 * A worker keeps the spot the book remembers while it still fits, so an apprentice whose tool does
 * not change stays put.
 */
export function assignWork(workers: Worker[], book: SpotBook, rings: number): Map<string, Work> {
  const sorted = [...workers].sort((a, b) => a.id.localeCompare(b.id));
  const taken = new Map<string, Set<number>>();
  const claim = (site: string, n: number) => {
    const set = taken.get(site) ?? new Set<number>();
    set.add(n);
    taken.set(site, set);
  };
  const lowestFree = (site: string) => {
    const set = taken.get(site);
    let n = 0;
    while (set?.has(n)) n++;
    return n;
  };
  const assigned = new Map<string, { site: string; n: number }>();

  for (const worker of sorted) {
    const kept = Object.hasOwn(book, worker.id) ? book[worker.id]! : undefined;
    // An extra site is opened for lack of room, so it is re-judged: a nearer site that has freed up is taken back.
    if (!kept || kept.site.startsWith("extra.") || taken.get(kept.site)?.has(kept.n) || !siteFits(kept.site, worker, rings)) continue;
    if (kept.n >= capacityOf(kept.site, rings)) continue;
    claim(kept.site, kept.n);
    assigned.set(worker.id, kept);
  }

  for (const worker of sorted) {
    if (assigned.has(worker.id)) continue;
    let site: string;
    if (worker.activity === "edit") site = `scaffold:${worker.project}`;
    // A git worker at its scaffold never fits there, so it is re-judged each time and takes a freed market spot back.
    else if (worker.activity === "git") site = lowestFree(MARKET_SITE) < MARKET_SPOTS.length ? MARKET_SITE : `scaffold:${worker.project}`;
    else {
      const kinds = SITES_OF[worker.activity]!;
      const away = (p: { at: Plot }) => Math.hypot(p.at.x - worker.door.x, p.at.y - worker.door.y);
      const nearest = pocketsFor(rings)
        .filter((p) => kinds.includes(p.kind) && lowestFree(p.id) < p.spots)
        .sort((a, b) => away(a) - away(b) || (a.id < b.id ? -1 : 1))[0];
      site = nearest?.id ?? openExtra(EXTRA_OF[worker.activity]!, rings, lowestFree);
    }
    const before = Object.hasOwn(book, worker.id) ? book[worker.id]! : undefined;
    const keepsN = before?.site === site && !taken.get(site)?.has(before.n) && before.n < capacityOf(site, rings);
    const n = keepsN ? before.n : lowestFree(site);
    claim(site, n);
    assigned.set(worker.id, { site, n });
  }

  const work = new Map<string, Work>();
  for (const worker of sorted) {
    const { site, n } = assigned.get(worker.id)!;
    const pocket = site === MARKET_SITE ? undefined : pocketById(site, rings);
    const at = site === MARKET_SITE ? MARKET_SPOTS[n] : pocket && spotOf(pocket, n);
    work.set(worker.id, { activity: worker.activity, site, n, ...(at ? { at } : {}) });
  }
  return work;
}

export { doorOf };
