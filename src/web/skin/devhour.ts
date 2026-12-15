import { hourOf, phaseAt, timeOfHour, type Phase } from "./daylight";

/** The hour the sky is forced to; `undefined` is live. Stall and timestamps never read it, so forcing night cannot stall a session. */
export type DevHour = number | undefined;

export type DevAction = { kind: "set"; hour: number } | { kind: "step"; real: number } | { kind: "live" };

const STEP_HOURS = 6;

const wrap = (hour: number) => ((hour % 24) + 24) % 24;

/** `?time=19` or `?time=19:30`; anything else leaves the sky live. */
export function parseTime(search: string): DevHour {
  const raw = new URLSearchParams(search).get("time");
  const match = raw === null ? null : /^(\d{1,2})(?::(\d{2}))?$/.exec(raw.trim());
  if (!match) return undefined;
  const hours = Number(match[1]);
  const minutes = Number(match[2] ?? 0);
  if (hours > 24 || minutes > 59) return undefined;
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
