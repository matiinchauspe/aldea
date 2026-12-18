import { nextInState } from "../model/states";
import { nextWorkshopWith, type PullKind } from "../model/plates";
import type { Plates } from "./usePlates";
import type { Apprentice, Village } from "../model/village";
import type { Selection } from "./workshop/useWorkshop";

export type Counter = "waiting" | "working" | PullKind;

export type CycleTarget =
  | { kind: "agent"; apprentice: Apprentice; selection: Selection | undefined }
  | { kind: "workshop"; selection: Selection };

export function selectionOf(apprentice: Apprentice): Selection | undefined {
  if (apprentice.place === "workshop") return { project: apprentice.project };
  return apprentice.place === "outskirts" ? {} : undefined;
}

/** `current` is an agent id for the agent counters but a workshop project for the PR ones. */
export function cycleTarget(counter: Counter, village: Village, plates: Plates | undefined, now: Date, current?: string): CycleTarget | undefined {
  if (counter === "waiting" || counter === "working") {
    const apprentice = nextInState(village, now, counter, current);
    return apprentice && { kind: "agent", apprentice, selection: selectionOf(apprentice) };
  }
  const workshop = nextWorkshopWith(village, plates, counter, current);
  return workshop && { kind: "workshop", selection: { project: workshop.project } };
}
