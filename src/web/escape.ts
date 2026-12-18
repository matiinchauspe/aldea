export function escapeStep(open: { overlay?: boolean; terminal: boolean; panel: boolean; back?: boolean }): "overlay" | "terminal" | "back" | "panel" | undefined {
  if (open.overlay) return "overlay";
  if (open.terminal) return "terminal";
  if (open.panel && open.back) return "back";
  return open.panel ? "panel" : undefined;
}
