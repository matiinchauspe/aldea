const RESIZE = /^\u0000resize:(\d+)x(\d+)$/;
const SCROLL = /^\u0000scroll:(-?\d+)$/;

/** Keystrokes travel verbatim, so a resize cannot ride a JSON envelope; no key press can type this whole string. */
export function resizeMessage(cols: number, rows: number): string {
  return `\u0000resize:${cols}x${rows}`;
}

export function parseResize(message: string): { cols: number; rows: number } | undefined {
  const match = RESIZE.exec(message);
  if (!match) return undefined;
  return { cols: Number(match[1]), rows: Number(match[2]) };
}

export function scrollMessage(lines: number): string {
  return `\u0000scroll:${lines}`;
}

export function parseScroll(message: string): number | undefined {
  const match = SCROLL.exec(message);
  return match ? Number(match[1]) : undefined;
}
