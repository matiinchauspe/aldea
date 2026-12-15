import type { Activity } from "./activity";
import { doorOf, MARKET, overflowFor, POCKET_SPOTS, pocketsFor, REACH, RESOURCE_OF, spotAround } from "./pockets";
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
      const kind = RESOURCE_OF[worker.activity]!;
      return site === `edge.${kind}` || pocketsFor(rings).some((p) => p.id === site && p.kind === kind);
    }
  }
}

export function centerOf(site: string, rings: number): Plot | undefined {
  if (site === MARKET_SITE) return MARKET;
  if (site.startsWith("scaffold:")) return undefined;
  const edge = site.match(/^edge\.(grove|outcrop|pond)$/);
  if (edge) return overflowFor(edge[1] as "grove" | "outcrop" | "pond", rings).at;
  return pocketsFor(rings).find((p) => p.id === site)?.at;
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
    // The overflow is for lack of room, so it is re-judged: a pocket that has freed up is taken back.
    if (!kept || kept.site.startsWith("edge.") || taken.get(kept.site)?.has(kept.n) || !siteFits(kept.site, worker, rings)) continue;
    if (kept.site === MARKET_SITE && kept.n >= MARKET_SPOTS.length) continue;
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
      const kind = RESOURCE_OF[worker.activity]!;
      const near = pocketsFor(rings)
        .filter((p) => p.kind === kind && Math.hypot(p.at.x - worker.door.x, p.at.y - worker.door.y) <= REACH)
        .sort((a, b) => Math.hypot(a.at.x - worker.door.x, a.at.y - worker.door.y) - Math.hypot(b.at.x - worker.door.x, b.at.y - worker.door.y) || (a.id < b.id ? -1 : 1));
      site = near.find((p) => lowestFree(p.id) < POCKET_SPOTS)?.id ?? `edge.${kind}`;
    }
    const before = Object.hasOwn(book, worker.id) ? book[worker.id]! : undefined;
    const keepsN = before?.site === site && !taken.get(site)?.has(before.n) && (site !== MARKET_SITE || before.n < MARKET_SPOTS.length);
    const n = keepsN ? before.n : lowestFree(site);
    claim(site, n);
    assigned.set(worker.id, { site, n });
  }

  const work = new Map<string, Work>();
  for (const worker of sorted) {
    const { site, n } = assigned.get(worker.id)!;
    const center = centerOf(site, rings);
    const at = site === MARKET_SITE ? MARKET_SPOTS[n] : center && spotAround(center, n);
    work.set(worker.id, { activity: worker.activity, site, n, ...(at ? { at } : {}) });
  }
  return work;
}

export { doorOf };
