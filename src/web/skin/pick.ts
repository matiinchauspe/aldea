import type { Apprentice, Workshop } from "../../model/village";
import { inPolygon, type Pt } from "./iso";

export interface PersonHit {
  apprentice: Apprentice;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface BuildingHit {
  workshop: Workshop;
  /** The building's silhouette in canvas pixels. */
  outline: Pt[];
}

export type Picked = { kind: "apprentice"; apprentice: Apprentice } | { kind: "workshop"; workshop: Workshop };

/**
 * Both lists are in draw order, back to front, so the last match is the one on top. People win over
 * any building they stand in front of. Tool plaques are not in either list, so a click on one lands
 * on whatever is under it.
 */
export function pick(x: number, y: number, people: readonly PersonHit[], buildings: readonly BuildingHit[]): Picked | undefined {
  const person = people.findLast((p) => x >= p.left && x <= p.right && y >= p.top && y <= p.bottom);
  if (person) return { kind: "apprentice", apprentice: person.apprentice };
  const building = buildings.findLast((b) => inPolygon(b.outline, x, y));
  return building ? { kind: "workshop", workshop: building.workshop } : undefined;
}

/**
 * The caller holds the selection and can close it without the canvas, so a click is compared with
 * what the caller holds now. Undefined leaves the selection alone; `{ workshop: undefined }` clears it.
 */
export function reselect(picked: Picked | undefined, selected: string | undefined): { workshop: Workshop | undefined } | undefined {
  const workshop = picked?.kind === "workshop" ? picked.workshop : undefined;
  return workshop?.project === selected ? undefined : { workshop };
}
