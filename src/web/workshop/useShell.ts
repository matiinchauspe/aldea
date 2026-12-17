import { useCallback, useEffect, useRef, useState } from "react";
import type { ShellDir } from "../../model/shell";
import type { TerminalWindow } from "../../terminal/host";

export interface Shell {
  /** Undefined until the server answers, or when it answers with an error. */
  dir: ShellDir | undefined;
  busy: boolean;
  error: string | undefined;
  open(): void;
}

export function useShell(project: string, onOpened: (window: TerminalWindow) => void): Shell {
  const [dir, setDir] = useState<ShellDir | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const pending = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setDir(undefined);
    setError(undefined);
    fetch(`/api/shell?project=${encodeURIComponent(project)}`)
      .then((response) => (response.ok ? (response.json() as Promise<ShellDir>) : undefined))
      .then((answer) => !cancelled && setDir(answer))
      .catch(() => !cancelled && setDir(undefined));
    return () => {
      cancelled = true;
    };
  }, [project]);

  const open = useCallback(async () => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch("/api/shell", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ project }),
      });
      const body = (await response.json().catch(() => undefined)) as
        | { window?: TerminalWindow; reason?: "no-repo"; error?: string }
        | undefined;
      if (response.ok && body?.window) onOpened(body.window);
      else if (body?.reason) setDir({ reason: body.reason });
      else setError(body?.error ?? String(response.status));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }, [project, onOpened]);

  return { dir, busy, error, open: () => void open() };
}
