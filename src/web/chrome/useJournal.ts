import { useEffect, useRef, useState } from "react";
import type { Village } from "../../model/village";
import { journal, record, type Entry } from "./journal";

export function useJournal(village: Village | undefined): Entry[] {
  const [log, setLog] = useState<Entry[]>([]);
  const last = useRef<Village | undefined>(undefined);
  useEffect(() => {
    if (!village) return;
    const fresh = journal(last.current, village, new Date());
    last.current = village;
    if (fresh.length > 0) setLog((kept) => record(kept, fresh));
  }, [village]);
  return log;
}
