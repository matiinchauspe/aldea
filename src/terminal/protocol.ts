const RESIZE = /^\u0000resize:(\d+)x(\d+)$/;

/** Keystrokes travel verbatim, so a resize cannot ride a JSON envelope; no key press can type this whole string. */
export function resizeMessage(cols: number, rows: number): string {
  return `\u0000resize:${cols}x${rows}`;
}

export function parseResize(message: string): { cols: number; rows: number } | undefined {
  const match = RESIZE.exec(message);
  if (!match) return undefined;
  return { cols: Number(match[1]), rows: Number(match[2]) };
}
