import { useEffect, useRef, useState } from "react";
import type { Lang } from "../../i18n";
import type { Village } from "../../model/village";
import { agentWords } from "../rail/words";
import { journal, record, shownAt, type Logged, type Shown } from "./journal";

/**
 * `now` is the page's clock tick: a stall arrives with no new frame, so the log re-reads on it too. A line is worded
 * when it is written, so a later language switch leaves the earlier lines as they were.
 */
export function useJournal(village: Village | undefined, now: number, lang: Lang): Logged[] {
  const [log, setLog] = useState<Logged[]>([]);
  const last = useRef<Shown | undefined>(undefined);
  useEffect(() => {
    if (!village) return;
    const at = new Date(now);
    const fresh = journal(last.current, village, at, agentWords(lang));
    last.current = shownAt(village, at);
    if (fresh.length > 0) setLog((kept) => record(kept, fresh, Date.now()));
  }, [village, now, lang]);
  return log;
}
