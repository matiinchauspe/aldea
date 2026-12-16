import { describe, expect, test } from "bun:test";
import { dictionary, loadLang, saveLang, t } from "./i18n";

describe("dictionary", () => {
  test("both languages carry the same keys, each with its own text", () => {
    expect(Object.keys(dictionary.es).sort()).toEqual(Object.keys(dictionary.en).sort());
    for (const key of Object.keys(dictionary.en) as (keyof typeof dictionary.en)[]) {
      expect(dictionary.es[key].length).toBeGreaterThan(0);
    }
  });

  test("the Town Square is the Plaza in Spanish", () => {
    expect(t("en", "townSquare")).toBe("Town Square");
    expect(t("es", "townSquare")).toBe("Plaza");
  });

  test("fills the named slots a line carries, and leaves an unfilled one visible", () => {
    expect(t("en", "logArrivedWorkshop", { who: "#31", workshop: "tenaza" })).toBe("#31: new apprentice, goes to tenaza");
    expect(t("es", "logOpened", { count: 12 })).toBe("aldea abierta · 12 aprendices");
    expect(t("en", "logLeft")).toBe("{who}: walks off down the road");
  });
});

describe("language choice", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
  };

  test("defaults to English, and survives a reload once chosen", () => {
    const storage = memory();
    expect(loadLang(storage)).toBe("en");
    saveLang(storage, "es");
    expect(loadLang(storage)).toBe("es");
  });

  test("ignores a stored value that is not a language", () => {
    const storage = memory();
    storage.setItem("aldea.lang", "fr");
    expect(loadLang(storage)).toBe("en");
  });

  test("falls back to English when storage throws", () => {
    const blocked = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    };
    expect(loadLang(blocked)).toBe("en");
    expect(() => saveLang(blocked, "es")).not.toThrow();
  });
});
