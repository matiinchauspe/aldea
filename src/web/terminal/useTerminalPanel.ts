import { useCallback, useState } from "react";
import type { Apprentice } from "../../model/village";
import type { TerminalWindow } from "../../terminal/host";
import { windowFor } from "../../terminal/link";

export interface OpenTerminal {
  window: TerminalWindow;
  title: string;
}

/** An apprentice with no window in aldea's tmux session opens nothing: those are read-only. */
export function useTerminalPanel() {
  const [open, setOpen] = useState<OpenTerminal | undefined>();
  const select = useCallback(async (apprentice: Apprentice) => {
    try {
      const response = await fetch("/api/terminals");
      if (!response.ok) return;
      const window = windowFor(apprentice.project, (await response.json()) as TerminalWindow[]);
      if (window) setOpen({ window, title: apprentice.nameplate });
    } catch {
      // aldea's own server is unreachable; the village's connecting state already says so.
    }
  }, []);
  const show = useCallback((window: TerminalWindow, title: string) => setOpen({ window, title }), []);
  return { open, select, show, close: useCallback(() => setOpen(undefined), []) };
}
