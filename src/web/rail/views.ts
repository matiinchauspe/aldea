import type { Workshop } from "../../model/village";
import type { Selection } from "../workshop/useWorkshop";

interface Input {
  village: { workshops: readonly Pick<Workshop, "project" | "inForge">[] } | undefined;
  selection: Selection | undefined;
  forgeOpen: boolean;
  terminalOpen: boolean;
}

/** The terminal ignores the village: unmounting it on a Tenaza outage would close its socket and dispose its scrollback. */
export function railViews({ village, selection, forgeOpen, terminalOpen }: Input) {
  const selected = selection && village ? village.workshops.find((w) => w.project === selection.project) : undefined;
  const panelOpen = selection !== undefined && village !== undefined && (selection.project === undefined || selected !== undefined);
  const forgeShown = forgeOpen && (village?.workshops.some((w) => w.inForge) ?? false);
  return { panelOpen, forgeShown, railOpen: panelOpen || forgeShown || terminalOpen };
}
