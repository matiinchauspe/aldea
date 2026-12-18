import type { Apprentice, Workshop } from "../../model/village";
import type { Box } from "./declutter";
import { inPolygon, type Pt } from "./iso";

export interface PersonHit {
  apprentice: Apprentice;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Both polygons are in canvas pixels. */
export interface BuildingHit {
  workshop: Workshop;
  outline: Pt[];
  reach: Pt[];
  /** A Forge bay opens the Forge, so the human picks the station from its list. */
  forge?: boolean;
}

export type Picked =
  | { kind: "apprentice"; apprentice: Apprentice }
  | { kind: "workshop"; workshop: Workshop; via?: "forge" }
  | { kind: "forge" }
  /** `at` is the crowd's middle in world pixels, where a click flies the camera. */
  | { kind: "cluster"; at: Pt; label: string; ids: readonly string[] }
  | { kind: "outskirts" };

export interface PlateHit extends Box {
  target: Picked;
}

export interface Hits {
  plates?: readonly PlateHit[];
  people?: readonly PersonHit[];
  camp?: readonly Pt[];
  buildings?: readonly BuildingHit[];
}

const within = (b: Box, x: number, y: number) => x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height;

/**
 * Every list is in draw order, back to front, so the last match is the one on top. Plates are drawn
 * over the whole scene, so they win first; then people, who stand in front of any building.
 */
export function pick(x: number, y: number, hits: Hits): Picked | undefined {
  const plate = hits.plates?.findLast((p) => within(p, x, y));
  if (plate) return plate.target;
  const person = hits.people?.findLast((p) => x >= p.left && x <= p.right && y >= p.top && y <= p.bottom);
  if (person) return { kind: "apprentice", apprentice: person.apprentice };
  if (hits.camp && inPolygon(hits.camp, x, y)) return { kind: "outskirts" };
  const building = hits.buildings?.findLast((b) => inPolygon(b.outline, x, y));
  if (!building) return undefined;
  return building.forge ? { kind: "forge" } : { kind: "workshop", workshop: building.workshop };
}

export function hovered(x: number, y: number, people: readonly PersonHit[], buildings: readonly BuildingHit[]): string | undefined {
  const hit = pick(x, y, { people, buildings });
  if (hit) return hit.kind === "workshop" ? hit.workshop.project : undefined;
  const near = buildings.findLast((b) => inPolygon(b.reach, x, y));
  return near?.forge ? undefined : near?.workshop.project;
}

/**
 * The caller holds the selection and can close it without the canvas, so a click is compared with
 * what the caller holds now. Undefined leaves the selection alone; `{ workshop: undefined }` clears it.
 */
export function reselect(picked: Picked | undefined, selected: string | undefined): { workshop: Workshop | undefined; via?: "forge" } | undefined {
  const workshop = picked?.kind === "workshop" ? picked.workshop : undefined;
  if (workshop?.project === selected) return undefined;
  return picked?.kind === "workshop" && picked.via ? { workshop, via: picked.via } : { workshop };
}
