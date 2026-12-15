const RATE = 7;
/** A stalled frame, as in a throttled tab, would otherwise snap the roof the whole way. */
const MAX_DT = 0.05;
const SETTLE = 0.003;

/** Eases on elapsed seconds, so a roof takes the same time at any frame rate. */
export function easeOpen(from: number, target: number, dt: number): number {
  const next = from + (target - from) * (1 - Math.exp(-RATE * Math.min(dt, MAX_DT)));
  return Math.abs(target - next) < SETTLE ? target : next;
}

export interface RoofCause {
  roofsOff: boolean;
  hover: string | undefined;
  selected: string | undefined;
  terminal: string | undefined;
}

export function opensFor(cause: RoofCause, project: string): boolean {
  return cause.roofsOff || cause.hover === project || (cause.selected === project && cause.terminal === undefined);
}
