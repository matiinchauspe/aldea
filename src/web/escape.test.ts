import { describe, expect, test } from "bun:test";
import { escapeStep } from "./escape";

describe("escapeStep", () => {
  test("the terminal closes first, even with a panel open beside it", () => {
    expect(escapeStep({ terminal: true, panel: true })).toBe("terminal");
    expect(escapeStep({ terminal: true, panel: false })).toBe("terminal");
  });

  test("then the panel, the Outskirts panel included", () => {
    expect(escapeStep({ terminal: false, panel: true })).toBe("panel");
  });

  test("a station opened from the Forge steps back to the Forge's list before closing", () => {
    expect(escapeStep({ terminal: false, panel: true, back: true })).toBe("back");
    expect(escapeStep({ terminal: true, panel: true, back: true })).toBe("terminal");
  });

  test("with nothing open there is nothing to close", () => {
    expect(escapeStep({ terminal: false, panel: false })).toBeUndefined();
  });
});

describe("an open overlay closes before anything under it", () => {
  test("the shortcut sheet or the activity history goes first", () => {
    expect(escapeStep({ overlay: true, terminal: true, panel: true })).toBe("overlay");
    expect(escapeStep({ overlay: false, terminal: true, panel: true })).toBe("terminal");
  });
});
