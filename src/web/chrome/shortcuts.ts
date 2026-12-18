import type { Key } from "../../i18n";
import { TRAIN_KEY } from "../workshop/train";

export type Action = "next" | "train" | "roofs" | "hour" | "timeBar" | "zoom" | "fit" | "sheet" | "close";

/** `keys` are what the page's own handler answers; training and the zoom are answered where they live. */
export const SHORTCUTS: readonly { action: Action; shown: string; label: Key; keys?: readonly string[] }[] = [
  { action: "next", shown: "N", label: "nextWaiting", keys: ["n", "N"] },
  { action: "train", shown: TRAIN_KEY.toUpperCase(), label: "trainAgent" },
  { action: "roofs", shown: "R", label: "keyRoofs", keys: ["r", "R"] },
  { action: "zoom", shown: "+ / −", label: "keyZoom" },
  { action: "fit", shown: "0", label: "zoomFit" },
  { action: "hour", shown: "T", label: "keyHour", keys: ["t", "T"] },
  { action: "timeBar", shown: "D", label: "keyTimeBar", keys: ["d", "D"] },
  { action: "sheet", shown: "?", label: "shortcutsTitle", keys: ["?"] },
  { action: "close", shown: "Esc", label: "keyClose", keys: ["Escape"] },
];

export function actionOf(key: string): Action | undefined {
  return SHORTCUTS.find((s) => s.keys?.includes(key))?.action;
}

export function withKey(label: string, action: Action): string {
  const row = SHORTCUTS.find((s) => s.action === action);
  return row ? `${label} (${row.shown})` : label;
}

export const HINTS_STORAGE_KEY = "aldea.hintsSeen";

/** A hint that storage cannot mark would otherwise return on every load. */
export function loadHintsSeen(storage: Pick<Storage, "getItem"> | undefined): boolean {
  try {
    return storage === undefined || storage.getItem(HINTS_STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

export function saveHintsSeen(storage: Pick<Storage, "setItem"> | undefined): void {
  try {
    storage?.setItem(HINTS_STORAGE_KEY, "1");
  } catch {
    // Only costs the hint showing once more.
  }
}
