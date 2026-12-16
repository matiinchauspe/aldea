import type { Activity } from "./activity";

/**
 * Tenaza sends only a session's last tool, so the history the trade is judged on is built here and
 * carried from one build to the next.
 */
export interface TradeMemory {
  trade: Activity;
  /** The `lastTool.ts` already counted: the poll rebuilds from the same board, which is no new call. */
  seen: string;
  calls: { activity: Activity; at: number }[];
}

export type TradeBook = Record<string, TradeMemory>;

const TRADE_WINDOW_MS = 60_000;
const TAKEOVER_SHARE = 0.6;
/** Long enough that a burst of another activity never sends an apprentice across the map. */
const SUSTAIN_MS = 20_000;

export function recordCall(memory: TradeMemory | undefined, activity: Activity | undefined, ts: string | undefined): TradeMemory | undefined {
  if (ts === undefined || activity === undefined || memory?.seen === ts) return memory;
  const at = Date.parse(ts);
  if (Number.isNaN(at)) return memory;
  if (!memory) return { trade: activity, seen: ts, calls: [{ activity, at }] };
  const latest = Math.max(at, ...memory.calls.map((c) => c.at));
  const calls = [...memory.calls, { activity, at }].filter((c) => c.at > latest - TRADE_WINDOW_MS);
  return { trade: tradeOf(memory.trade, calls), seen: ts, calls };
}

/** Hysteresis: activities that merely alternate never cross the share, so the apprentice stays put. */
function tradeOf(incumbent: Activity, calls: TradeMemory["calls"]): Activity {
  const counts = new Map<Activity, number>();
  for (const c of calls) counts.set(c.activity, (counts.get(c.activity) ?? 0) + 1);
  let challenger: Activity | undefined;
  for (const [activity, n] of [...counts].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (activity !== incumbent && n > (challenger ? counts.get(challenger)! : 0)) challenger = activity;
  }
  if (!challenger) return incumbent;
  const n = counts.get(challenger)!;
  const plurality = n > Math.max(0, ...[...counts].filter(([a]) => a !== challenger).map(([, m]) => m));
  // An incumbent with no call left in the window has nothing to hold on with, so a plurality is enough.
  const dominates = n > TAKEOVER_SHARE * calls.length || (!counts.has(incumbent) && plurality);
  const times = calls.filter((c) => c.activity === challenger).map((c) => c.at);
  return dominates && Math.max(...times) - Math.min(...times) >= SUSTAIN_MS ? challenger : incumbent;
}
