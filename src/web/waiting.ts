import { nextWaiting } from "../model/states";
import type { Apprentice, Village } from "../model/village";
import type { Selection } from "./workshop/useWorkshop";

export interface WaitingTarget {
  apprentice: Apprentice;
  /** The panel to open beside the terminal; the Square has none. */
  selection: Selection | undefined;
}

export function selectionOf(apprentice: Apprentice): Selection | undefined {
  if (apprentice.place === "workshop") return { project: apprentice.project };
  return apprentice.place === "outskirts" ? {} : undefined;
}

export function waitingTarget(village: Village, now: Date, current?: string): WaitingTarget | undefined {
  const apprentice = nextWaiting(village, now, current);
  return apprentice && { apprentice, selection: selectionOf(apprentice) };
}
