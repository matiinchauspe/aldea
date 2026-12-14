import type { TerminalWindow } from "./host";

/**
 * Tenaza's board does not say which tmux pane a session runs in, so match by directory. Two
 * candidates is a guess, so none.
 */
export function windowFor(project: string, windows: TerminalWindow[]): TerminalWindow | undefined {
  const inside = windows.filter((w) => w.path === project || w.path.startsWith(`${project}/`));
  return inside.length === 1 ? inside[0] : undefined;
}
