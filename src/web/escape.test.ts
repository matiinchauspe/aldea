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

  test("with nothing open there is nothing to close", () => {
    expect(escapeStep({ terminal: false, panel: false })).toBeUndefined();
  });
});
