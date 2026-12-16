import { useCallback, useEffect, useRef, useState } from "react";
import type { Readiness } from "../../server/apprentice";
import type { TerminalWindow } from "../../terminal/host";

export interface Training {
  readiness: Readiness | undefined;
  busy: boolean;
  error: string | undefined;
  train(project: string): void;
}

/** One hook for the header button and the shortcut, so a press of either is the same press. */
export function useTrain(project: string | undefined, onCreated: (window: TerminalWindow, title: string) => void): Training {
  const [readiness, setReadiness] = useState<Readiness | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const pending = useRef(false);

  useEffect(() => {
    fetch("/api/apprentice")
      .then((response) => response.json() as Promise<Readiness>)
      .then(setReadiness)
      .catch(() => setReadiness(undefined));
  }, []);

  useEffect(() => setError(undefined), [project]);

  const train = useCallback(
    async (target: string) => {
      if (pending.current || readiness?.ready !== true) return;
      pending.current = true;
      setBusy(true);
      setError(undefined);
      try {
        const response = await fetch("/api/apprentice", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ project: target }),
        });
        const body = (await response.json().catch(() => undefined)) as
          | { window?: TerminalWindow; ticket?: string; error?: string }
          | undefined;
        if (response.ok && body?.window) onCreated(body.window, body.ticket ?? target);
        else setError(body?.error ?? String(response.status));
      } catch (failure) {
        setError(failure instanceof Error ? failure.message : String(failure));
      } finally {
        pending.current = false;
        setBusy(false);
      }
    },
    [readiness, onCreated],
  );

  return { readiness, busy, error, train: (target) => void train(target) };
}
