import { useEffect, useState } from "react";
import type { SheetError } from "../model/sheet";
import type { Village } from "../model/village";
import type { VillageMessage } from "../server/server";

export type VillageState =
  | { status: "connecting" }
  | { status: "down" }
  | { status: "up"; village: Village; sheetError?: SheetError };

/** EventSource reconnects on its own, so a dropped aldea server shows as connecting, never as Tenaza down. */
export function useVillage(): VillageState {
  const [state, setState] = useState<VillageState>({ status: "connecting" });
  useEffect(() => {
    const source = new EventSource("/api/village");
    source.onmessage = (event) => setState(JSON.parse(event.data) as VillageMessage);
    source.onerror = () => setState({ status: "connecting" });
    return () => source.close();
  }, []);
  return state;
}
