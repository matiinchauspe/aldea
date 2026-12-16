export function escapeStep(open: { terminal: boolean; panel: boolean }): "terminal" | "panel" | undefined {
  if (open.terminal) return "terminal";
  return open.panel ? "panel" : undefined;
}
