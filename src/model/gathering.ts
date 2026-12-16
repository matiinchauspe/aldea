import type { Activity } from "./activity";
import { doorOf, EXTRA_OF, extraSite, MARKET_SPOTS, marketsFor, pocketById, pocketsFor, SITES_OF, spotOf, type Market } from "./pockets";
import type { Plot } from "./scatter";

export interface Work {
  activity: Activity;
  site: string;
  n: number;
  /** Absent at a scaffold: only the skin knows the building it stands against. */
  at?: Plot;
  drop?: Drop;
}

export interface Drop {
  market: string;
  n: number;
}

export type SpotBook = Record<string, { site: string; n: number; drop?: Drop }>;

export interface Worker {
  id: string;
  project: string;
  activity: Activity;
  door: Plot;
}

function siteFits(site: string, worker: Worker, world: number): boolean {
  switch (worker.activity) {
    case "edit":
      return site === `scaffold:${worker.project}`;
    default: {
      const kind = pocketById(site, world)?.kind;
      return kind !== undefined && SITES_OF[worker.activity]!.includes(kind);
    }
  }
}

export function centerOf(site: string, world: number): Plot | undefined {
  if (site.startsWith("scaffold:")) return undefined;
  return pocketById(site, world)?.at;
}

function capacityOf(site: string, world: number): number {
  return pocketById(site, world)?.spots ?? Infinity;
}

function openExtra(kind: NonNullable<(typeof EXTRA_OF)[Activity]>, world: number, lowestFree: (site: string) => number): string {
  for (let k = 0; ; k++) {
    const extra = extraSite(kind, k, world);
    if (lowestFree(extra.id) < extra.spots) return extra.id;
  }
}

/**
 * A worker keeps the spot the book remembers while it still fits, so an apprentice whose tool does
 * not change stays put.
 */
export function assignWork(workers: Worker[], book: SpotBook, world: number): Map<string, Work> {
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
  const assigned = new Map<string, { site: string; n: number; drop?: Drop }>();

  for (const worker of sorted) {
    const kept = Object.hasOwn(book, worker.id) ? book[worker.id]! : undefined;
    // An extra site is opened for lack of room, so it is re-judged: a nearer site that has freed up is taken back.
    if (!kept || kept.site.startsWith("extra.") || taken.get(kept.site)?.has(kept.n) || !siteFits(kept.site, worker, world)) continue;
    if (kept.n >= capacityOf(kept.site, world)) continue;
    claim(kept.site, kept.n);
    assigned.set(worker.id, kept);
  }

  for (const worker of sorted) {
    if (assigned.has(worker.id)) continue;
    let site: string;
    if (worker.activity === "edit") site = `scaffold:${worker.project}`;
    else {
      const kinds = SITES_OF[worker.activity]!;
      const away = (p: { at: Plot }) => Math.hypot(p.at.x - worker.door.x, p.at.y - worker.door.y);
      const nearest = pocketsFor(world)
        .filter((p) => kinds.includes(p.kind) && lowestFree(p.id) < p.spots)
        .sort((a, b) => away(a) - away(b) || (a.id < b.id ? -1 : 1))[0];
      site = nearest?.id ?? openExtra(EXTRA_OF[worker.activity]!, world, lowestFree);
    }
    const before = Object.hasOwn(book, worker.id) ? book[worker.id]! : undefined;
    const keepsN = before?.site === site && !taken.get(site)?.has(before.n) && before.n < capacityOf(site, world);
    const n = keepsN ? before.n : lowestFree(site);
    claim(site, n);
    assigned.set(worker.id, { site, n });
  }

  assignDrops(sorted, assigned, book, world);

  const work = new Map<string, Work>();
  for (const worker of sorted) {
    const { site, n, drop } = assigned.get(worker.id)!;
    const pocket = site.startsWith("scaffold:") ? undefined : pocketById(site, world);
    const at = pocket && spotOf(pocket, n);
    work.set(worker.id, { activity: worker.activity, site, n, ...(at ? { at } : {}), ...(drop ? { drop } : {}) });
  }
  return work;
}

/** With every Market full, a carrier queues in the nearest one's overflow row. */
function assignDrops(sorted: Worker[], assigned: Map<string, { site: string; n: number; drop?: Drop }>, book: SpotBook, world: number) {
  const markets = marketsFor(world);
  if (markets.length === 0) return;
  const carriers = sorted.filter((w) => w.activity === "git");
  const byNearness = new Map<string, Market[]>();
  const nearestTo = (site: string) => {
    let order = byNearness.get(site);
    if (!order) {
      const mine = centerOf(site, world) ?? { x: 0, y: 0 };
      const away = (m: Market) => Math.hypot(m.at.x - mine.x, m.at.y - mine.y);
      order = [...markets].sort((a, b) => away(a) - away(b) || (a.id < b.id ? -1 : 1));
      byNearness.set(site, order);
    }
    return order;
  };
  const taken = new Map<string, Set<number>>();
  const claim = (drop: Drop) => {
    const set = taken.get(drop.market) ?? new Set<number>();
    set.add(drop.n);
    taken.set(drop.market, set);
  };
  const lowestFree = (market: string) => {
    const set = taken.get(market);
    let n = 0;
    while (set?.has(n)) n++;
    return n;
  };

  for (const worker of carriers) {
    const kept = Object.hasOwn(book, worker.id) ? book[worker.id]!.drop : undefined;
    const entry = assigned.get(worker.id)!;
    if (!kept || kept.n >= MARKET_SPOTS || taken.get(kept.market)?.has(kept.n)) continue;
    if (nearestTo(entry.site)[0]!.id !== kept.market) continue;
    claim(kept);
    entry.drop = kept;
  }

  for (const worker of carriers) {
    const entry = assigned.get(worker.id)!;
    if (entry.drop) continue;
    const order = nearestTo(entry.site);
    const open = order.find((m) => lowestFree(m.id) < MARKET_SPOTS);
    const market = (open ?? order[0]!).id;
    const drop = { market, n: lowestFree(market) };
    claim(drop);
    entry.drop = drop;
  }
}

export { doorOf };
