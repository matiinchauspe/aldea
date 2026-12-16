import type { TerminalWindow } from "./host";

/** Why an apprentice has no terminal to show: each reason is a different thing for the human to do. */
export type NoTerminal = "ambiguous" | "elsewhere" | "outside-tmux";

export type TerminalLink = { window: TerminalWindow } | { reason: NoTerminal };

const inside = (project: string, windows: TerminalWindow[]) =>
  windows.filter((w) => w.path === project || w.path.startsWith(`${project}/`));

/**
 * Tenaza's board does not say which tmux pane a session runs in, so match by directory. Two
 * candidates in aldea's session is a guess, so none. A miss there is told apart by looking at the
 * rest of the tmux server: a window in another session is "elsewhere", none anywhere is taken as
 * outside tmux.
 */
export function linkFor(project: string, own: TerminalWindow[], elsewhere: TerminalWindow[]): TerminalLink {
  const here = inside(project, own);
  if (here.length === 1) return { window: here[0]! };
  if (here.length > 1) return { reason: "ambiguous" };
  return { reason: inside(project, elsewhere).length > 0 ? "elsewhere" : "outside-tmux" };
}
