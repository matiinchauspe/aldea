import { useEffect, useRef, useState } from "react";
import type { Village } from "../../model/village";
import { journal, record, shownAt, type Entry, type Shown } from "./journal";

/** `now` is the page's clock tick: a stall arrives with no new frame, so the log re-reads on it too. */
export function useJournal(village: Village | undefined, now: number): Entry[] {
  const [log, setLog] = useState<Entry[]>([]);
  const last = useRef<Shown | undefined>(undefined);
  useEffect(() => {
    if (!village) return;
    const at = new Date(now);
    const fresh = journal(last.current, village, at);
    last.current = shownAt(village, at);
    if (fresh.length > 0) setLog((kept) => record(kept, fresh));
  }, [village, now]);
  return log;
}
