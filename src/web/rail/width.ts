export const RAIL_DEFAULT = 392;
export const RAIL_MIN = 320;
/** The map keeps at least this much, so a rail dragged wide never hides the village. */
const MAP_MIN = 360;

export const RAIL_STORAGE_KEY = "aldea.rail.width";

export function railMax(whole: number): number {
  return Math.max(RAIL_MIN, whole - MAP_MIN);
}

export function clampRail(width: number, whole: number): number {
  return Math.round(Math.min(Math.max(width, RAIL_MIN), railMax(whole)));
}

export function loadRailWidth(storage: Pick<Storage, "getItem"> | undefined): number | undefined {
  try {
    const width = Number(storage?.getItem(RAIL_STORAGE_KEY));
    return Number.isFinite(width) && width > 0 ? width : undefined;
  } catch {
    return undefined;
  }
}

export function saveRailWidth(storage: Pick<Storage, "setItem"> | undefined, width: number): void {
  try {
    storage?.setItem(RAIL_STORAGE_KEY, String(width));
  } catch {
    // The width still applies for this page load without persistence.
  }
}
