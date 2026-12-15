import type { Activity } from "../../model/activity";
import type { Apprentice, Workshop } from "../../model/village";
import type { Spot } from "./walks";

/** Below this zoom the nameplates are too small to read one by one, so a crowd collapses into one badge. */
export const CLUSTER_BELOW = 0.6;

export interface PlateSpot {
  id: string;
  place: string;
  label: string;
  waiting: boolean;
  x: number;
  y: number;
  color: string;
}

export type Clustered =
  | { kind: "single"; spot: PlateSpot }
  | { kind: "cluster"; place: string; label: string; count: number; x: number; y: number; colors: string[]; ids: string[] };

const MAX_DOTS = 6;

/** A waiting apprentice needs a person, so its plate is never folded into a crowd. */
export function clusterPlates(spots: readonly PlateSpot[], zoom: number): Clustered[] {
  if (zoom >= CLUSTER_BELOW) return spots.map((spot) => ({ kind: "single", spot }));
  const groups = new Map<string, PlateSpot[]>();
  const out: Clustered[] = [];
  for (const spot of spots) {
    if (spot.waiting) {
      out.push({ kind: "single", spot });
      continue;
    }
    const group = groups.get(spot.place);
    if (group) group.push(spot);
    else groups.set(spot.place, [spot]);
  }
  for (const [place, group] of groups) {
    if (group.length === 1) {
      out.push({ kind: "single", spot: group[0]! });
      continue;
    }
    const n = group.length;
    out.push({
      kind: "cluster",
      place,
      label: `${group[0]!.label} · ${n}`,
      count: n,
      x: group.reduce((sum, s) => sum + s.x, 0) / n,
      y: group.reduce((sum, s) => sum + s.y, 0) / n,
      colors: [...new Set(group.map((s) => s.color))].slice(0, MAX_DOTS),
      ids: group.map((s) => s.id),
    });
  }
  return out;
}

export interface PlaceNames {
  square: string;
  forge: string;
  outskirts: string;
  market: string;
  grove: string;
  quarry: string;
  lake: string;
  road: string;
}

const ROAD_CELL = 7;
const SITE_NAME: Record<Activity, keyof PlaceNames | undefined> = { read: "grove", run: "quarry", web: "lake", git: "market", edit: undefined };

/**
 * Where an apprentice is, for grouping: its work site while it works, the road cell under it while
 * it walks, else the yard it stands in. A walker is keyed by road cell, not site: the road is shared by every trip.
 */
export function placeOf(input: { apprentice: Apprentice; workshop?: Workshop; at: Spot; walking: boolean; site?: string }, names: PlaceNames): { key: string; label: string } {
  const { apprentice, workshop, at } = input;
  if (input.walking) return { key: `road:${Math.floor(at.x / ROAD_CELL)},${Math.floor(at.y / ROAD_CELL)}`, label: names.road };
  if (input.site && apprentice.work) {
    // A git worker the full market sent home works at its scaffold, so the site names it, not the tool.
    const named = input.site.startsWith("scaffold:") ? undefined : SITE_NAME[apprentice.work.activity];
    return { key: input.site, label: named ? names[named] : (workshop?.name ?? apprentice.project) };
  }
  if (apprentice.place === "square") return { key: "square", label: names.square };
  if (apprentice.place === "outskirts") return { key: "outskirts", label: names.outskirts };
  if (workshop?.inForge) return { key: "forge", label: names.forge };
  return { key: `yard:${apprentice.project}`, label: workshop?.name ?? apprentice.project };
}
