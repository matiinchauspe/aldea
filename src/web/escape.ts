/** Esc peels one layer at a time, the most recent first: the terminal, then the panel under it. */
export function escapeStep(open: { terminal: boolean; panel: boolean }): "terminal" | "panel" | undefined {
  if (open.terminal) return "terminal";
  return open.panel ? "panel" : undefined;
}
