const channel = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export type Rgba = readonly [number, number, number, number];

export function parse(color: string): Rgba {
  const hex = /^#([0-9a-f]{6})$/i.exec(color);
  if (hex) {
    const n = parseInt(hex[1]!, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }
  const rgba = /^rgba?\(([^)]+)\)$/.exec(color);
  if (!rgba) throw new Error(`unreadable colour ${color}`);
  const [r = 0, g = 0, b = 0, a = 1] = rgba[1]!.split(",").map(Number);
  return [r, g, b, a];
}

/** Lays a possibly translucent colour over an opaque one. */
export function over(top: string, under: string): string {
  const [r, g, b, a] = parse(top);
  const [ur, ug, ub] = parse(under);
  const mix = (x: number, y: number) => Math.round(x * a + y * (1 - a));
  return `rgb(${mix(r, ur)},${mix(g, ug)},${mix(b, ub)})`;
}

function luminance(color: string): number {
  const [r, g, b] = parse(color);
  return 0.2126 * channel(r / 255) + 0.7152 * channel(g / 255) + 0.0722 * channel(b / 255);
}

/** WCAG 2 contrast ratio, 1 to 21. */
export function contrast(fg: string, bg: string): number {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a! + 0.05) / (b! + 0.05);
}

export const AA = 4.5;
