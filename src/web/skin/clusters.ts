import type { Activity } from "../../model/activity";
import { kindOfSite, SPOTS, type Resource } from "../../model/pockets";
import type { Apprentice, Workshop } from "../../model/village";
import type { Spot } from "./walks";

/** Below this zoom the nameplates are too small to read one by one, so a crowd collapses into one badge. */
export const CLUSTER_BELOW = 0.6;

/** A smaller crowd is countable by eye at far zoom, and a badge on it would add a label to every site in view. */
export const BADGE_AT = Object.fromEntries(Object.entries(SPOTS).map(([kind, spots]) => [kind, Math.floor(spots / 2) + 1])) as Record<Resource, number>;

export interface PlateSpot {
  id: string;
  place: string;
  kind?: Resource;
  label: string;
  waiting: boolean;
  x: number;
  y: number;
  color: string;
}

export type Clustered =
  | { kind: "single"; spot: PlateSpot }
  | { kind: "cluster"; place: string; label: string; count: number; x: number; y: number; colors: string[]; ids: string[] }
  | { kind: "quiet"; ids: string[] };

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
    const site = group[0]!.kind;
    if (site !== undefined && group.length < BADGE_AT[site]) {
      out.push({ kind: "quiet", ids: group.map((s) => s.id) });
      continue;
    }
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
  gold: string;
  lake: string;
  hunting: string;
  road: string;
}

const ROAD_CELL = 7;
const SITE_NAME: Record<Activity, keyof PlaceNames | undefined> = { read: "grove", run: "quarry", web: "lake", git: "gold", hunt: "hunting", edit: undefined };

/** A walker is keyed by road cell, not site: the road is shared by every trip, so a site key would split one crowd. */
export function placeOf(input: { apprentice: Apprentice; workshop?: Workshop; at: Spot; walking: boolean; site?: string }, names: PlaceNames): { key: string; label: string; kind?: Resource } {
  const { apprentice, workshop, at } = input;
  if (input.walking) return { key: `road:${Math.floor(at.x / ROAD_CELL)},${Math.floor(at.y / ROAD_CELL)}`, label: names.road };
  if (input.site && apprentice.work) {
    const named = SITE_NAME[apprentice.work.activity];
    return { key: input.site, label: named ? names[named] : (workshop?.name ?? apprentice.project), kind: kindOfSite(input.site) };
  }
  if (apprentice.place === "square") return { key: "square", label: names.square };
  if (apprentice.place === "outskirts") return { key: "outskirts", label: names.outskirts };
  if (workshop?.inForge) return { key: "forge", label: names.forge };
  return { key: `yard:${apprentice.project}`, label: workshop?.name ?? apprentice.project };
}
