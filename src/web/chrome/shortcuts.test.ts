import { describe, expect, test } from "bun:test";
import { t } from "../../i18n";
import { TRAIN_KEY } from "../workshop/train";
import { actionOf, HINTS_STORAGE_KEY, loadHintsSeen, saveHintsSeen, SHORTCUTS, withKey } from "./shortcuts";

describe("one table names every shortcut", () => {
  test("each key the page answers resolves to its action, in either case", () => {
    expect(actionOf("n")).toBe("next");
    expect(actionOf("N")).toBe("next");
    expect(actionOf("r")).toBe("roofs");
    expect(actionOf("t")).toBe("hour");
    expect(actionOf("d")).toBe("timeBar");
    expect(actionOf("?")).toBe("sheet");
    expect(actionOf("Escape")).toBe("close");
    expect(actionOf("x")).toBeUndefined();
  });

  test("the sheet lists the keys handled elsewhere too: training and the zoom", () => {
    const shown = SHORTCUTS.map((s) => s.shown);
    expect(shown).toContain(TRAIN_KEY.toUpperCase());
    expect(shown).toEqual(expect.arrayContaining(["+ / −", "0"]));
  });

  test("every row has words in both languages", () => {
    for (const row of SHORTCUTS) {
      expect(t("en", row.label).length).toBeGreaterThan(0);
      expect(t("es", row.label)).not.toBe(t("en", row.label));
    }
  });
});

describe("a control's tooltip names its shortcut", () => {
  test("the key follows the label in brackets", () => {
    expect(withKey("Roofs off", "roofs")).toBe("Roofs off (R)");
    expect(withKey("Próximo en espera", "next")).toBe("Próximo en espera (N)");
    expect(withKey("Shortcuts", "sheet")).toBe("Shortcuts (?)");
  });
});

describe("the hint bar shows once", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };

  test("unseen on first open, seen after a reload", () => {
    const storage = memory();
    expect(loadHintsSeen(storage)).toBe(false);
    saveHintsSeen(storage);
    expect(storage.getItem(HINTS_STORAGE_KEY)).toBe("1");
    expect(loadHintsSeen(storage)).toBe(true);
  });

  test("with storage blocked it counts as seen, so it never nags on every load", () => {
    const blocked = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadHintsSeen(blocked)).toBe(true);
    expect(() => saveHintsSeen(blocked)).not.toThrow();
  });
});
