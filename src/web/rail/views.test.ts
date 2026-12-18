import { describe, expect, test } from "bun:test";
import { railViews } from "./views";

const workshop = { project: "yunque", inForge: false };
const village = { workshops: [workshop, { project: "forge-one", inForge: true }] };

describe("railViews", () => {
  test("an open terminal keeps the rail whatever the village is doing", () => {
    for (const forgeOpen of [false, true]) {
      expect(railViews({ village: undefined, selection: { project: "yunque" }, forgeOpen, terminalOpen: true })).toEqual({
        panelOpen: false,
        forgeShown: false,
        railOpen: true,
      });
    }
  });

  test("without a terminal the rail waits on the village", () => {
    expect(railViews({ village: undefined, selection: { project: "yunque" }, forgeOpen: false, terminalOpen: false }).railOpen).toBe(false);
  });

  test("with the village up, a selected workshop or an occupied Forge opens the rail", () => {
    expect(railViews({ village, selection: { project: "yunque" }, forgeOpen: false, terminalOpen: false })).toMatchObject({ panelOpen: true, railOpen: true });
    expect(railViews({ village, selection: undefined, forgeOpen: true, terminalOpen: false })).toMatchObject({ forgeShown: true, railOpen: true });
  });

  test("a selection the village does not know opens nothing", () => {
    expect(railViews({ village, selection: { project: "gone" }, forgeOpen: false, terminalOpen: false }).railOpen).toBe(false);
  });
});
