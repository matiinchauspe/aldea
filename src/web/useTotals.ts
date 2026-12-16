import { useEffect, useState } from "react";

export interface Totals {
  pulls: number;
  tickets: number;
}

const REFRESH_MS = 60_000;

/** `active` is false while Tenaza is down, when the route answers 503; the last counts are kept rather than flashing zero. */
export function useTotals(active: boolean): Totals | undefined {
  const [totals, setTotals] = useState<Totals | undefined>();
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    const load = async () => {
      try {
        const response = await fetch("/api/totals");
        if (response.ok && !stopped) setTotals((await response.json()) as Totals);
      } catch {
        // The next tick retries.
      }
    };
    void load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [active]);
  return totals;
}
