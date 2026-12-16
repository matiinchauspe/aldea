import { hourOf, phaseAt, timeOfHour, type Phase } from "./daylight";

/** Only the sky reads it: a Date offset would also shift the stall check. */
export type DevHour = number | undefined;

export type DevAction = { kind: "set"; hour: number } | { kind: "step"; real: number } | { kind: "live" };

const STEP_HOURS = 6;

/** The slider stops a step short of 24, which would wrap to midnight and snap the thumb back to the start. */
export const SCRUB = { min: 0, max: 23.75, step: 0.25 };

const wrap = (hour: number) => ((hour % 24) + 24) % 24;

export function parseTime(search: string): DevHour {
  const raw = new URLSearchParams(search).get("time");
  const match = raw === null ? null : /^(\d{1,2})(?::(\d{2}))?$/.exec(raw.trim());
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (hours > 24 || minutes > 59 || (hours === 24 && minutes > 0)) return undefined;
  return wrap(hours + minutes / 60);
}

export function devHourReducer(current: DevHour, action: DevAction): DevHour {
  if (action.kind === "live") return undefined;
  if (action.kind === "set") return wrap(action.hour);
  return wrap(Math.floor(current ?? action.real) + STEP_HOURS);
}

export interface SkyView {
  hour: number;
  phase: Phase;
  time: string;
  dev: boolean;
}

export function skyView(dev: DevHour, now: Date): SkyView {
  const hour = dev ?? hourOf(now);
  return { hour, phase: phaseAt(hour), time: timeOfHour(hour), dev: dev !== undefined };
}
