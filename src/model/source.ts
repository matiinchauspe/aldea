/** A part of the panel that reads an outside source: `unavailable` carries why, so one failure never hides the rest. */
export type Source<T> = { status: "ok"; items: T } | { status: "unavailable"; reason: string } | { status: "none" };
