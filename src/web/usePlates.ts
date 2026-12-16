import { useEffect, useState } from "react";
import type { PlateFacts } from "../model/plates";

export type Plates = Readonly<Record<string, PlateFacts>>;

const REFRESH_MS = 60_000;

/** `active` is false while Tenaza is down, when the route answers 503; the last plates are kept rather than flashing empty. */
export function usePlates(active: boolean): Plates | undefined {
  const [plates, setPlates] = useState<Plates | undefined>();
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    const load = async () => {
      try {
        const response = await fetch("/api/plates");
        if (response.ok && !stopped) setPlates((await response.json()) as Plates);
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
  return plates;
}
