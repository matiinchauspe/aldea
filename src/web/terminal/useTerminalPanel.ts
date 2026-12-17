import { useCallback, useState } from "react";
import type { Apprentice } from "../../model/village";
import type { TerminalWindow } from "../../terminal/host";
import { linkFor, type TerminalLink } from "../../terminal/link";

export type OpenTerminal = TerminalLink & { title: string; apprenticeId?: string };

/** A miss opens the panel with the reason, so a touch never looks ignored. */
export function useTerminalPanel() {
  const [open, setOpen] = useState<OpenTerminal | undefined>();
  const select = useCallback(async (apprentice: Apprentice) => {
    try {
      const [own, elsewhere] = await Promise.all(
        ["/api/terminals", "/api/terminals/elsewhere"].map(async (path) => {
          const response = await fetch(path);
          if (!response.ok) throw new Error(path);
          return (await response.json()) as TerminalWindow[];
        }),
      );
      setOpen({ ...linkFor(apprentice.dir ?? apprentice.project, own!, elsewhere!, apprentice.tmux), title: apprentice.nameplate, apprenticeId: apprentice.id });
    } catch {
      // aldea's own server is unreachable; the village's connecting state already says so.
    }
  }, []);
  const show = useCallback((window: TerminalWindow, title: string) => setOpen({ window, title }), []);
  return { open, select, show, close: useCallback(() => setOpen(undefined), []) };
}
