export function escapeStep(open: { overlay?: boolean; terminal: boolean; panel: boolean }): "overlay" | "terminal" | "panel" | undefined {
  if (open.overlay) return "overlay";
  if (open.terminal) return "terminal";
  return open.panel ? "panel" : undefined;
}
