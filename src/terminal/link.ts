import type { TmuxPane } from "../model/board";
import { isShell as shellNamed } from "../model/shell";
import type { TerminalWindow } from "./host";

/** Why an apprentice has no terminal to show: each reason is a different thing for the human to do. */
export type NoTerminal = "ambiguous" | "elsewhere" | "outside-tmux";

export type TerminalLink = { window: TerminalWindow } | { reason: NoTerminal };

const isShell = (window: TerminalWindow) => shellNamed(window.name);

const inside = (project: string, windows: TerminalWindow[]) =>
  windows.filter((w) => !isShell(w) && (w.path === project || w.path.startsWith(`${project}/`)));

/**
 * A reported pane is exact, so a miss means its window is in another session. Without one, match by
 * directory: two candidates in aldea's session is a guess, so none; a miss is "elsewhere" when
 * another session matches, and is taken as outside tmux when none does.
 */
export function linkFor(project: string, own: TerminalWindow[], elsewhere: TerminalWindow[], tmux?: TmuxPane): TerminalLink {
  if (tmux) {
    const window = own.find((w) => !isShell(w) && w.tmux?.socket === tmux.socket && w.tmux.panes.includes(tmux.pane));
    return window ? { window } : { reason: "elsewhere" };
  }
  const here = inside(project, own);
  if (here.length === 1) return { window: here[0]! };
  if (here.length > 1) return { reason: "ambiguous" };
  return { reason: inside(project, elsewhere).length > 0 ? "elsewhere" : "outside-tmux" };
}
