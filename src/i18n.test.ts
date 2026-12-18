import { describe, expect, test } from "bun:test";
import { BRAND, dictionary, loadLang, saveLang, t } from "./i18n";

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
    expect(t("en", "logArrivedWorkshop", { who: "#31", workshop: "tenaza" })).toBe("#31: new agent, goes to tenaza");
    expect(t("es", "logOpened", { count: 12 })).toBe("Age of Agents abierto · 12 agentes");
    expect(t("en", "logLeft")).toBe("{who}: walks off down the road");
  });
});

describe("Age of Agents copy", () => {
  test("no visible line in either language calls an agent an apprentice", () => {
    for (const lang of ["en", "es"] as const) {
      for (const text of Object.values(dictionary[lang])) expect(text).not.toMatch(/apprentice|aprendi[zc]/i);
    }
  });

  test("no visible line says effort, a word the glossary keeps out of the baton's name", () => {
    for (const lang of ["en", "es"] as const) {
      for (const text of Object.values(dictionary[lang])) expect(text).not.toMatch(/effort|esfuerzo/i);
    }
  });

  test("the product is Age of Agents, while the tmux session keeps its aldea name", () => {
    expect(BRAND).toBe("Age of Agents");
    expect(t("en", "connecting")).toBe("Connecting to Age of Agents…");
    expect(t("es", "tenazaDownHint")).toStartWith("Age of Agents dibuja");
    expect(t("en", "noTerminalElsewhere")).toContain("`aldea` session");
  });

  test("the alerts toggle reads its state in both languages", () => {
    expect([t("en", "alertsOn"), t("en", "alertsMuted"), t("en", "muteAlerts"), t("en", "unmuteAlerts")]).toEqual([
      "Alerts on",
      "Alerts muted",
      "Mute alerts",
      "Turn alerts on",
    ]);
    expect([t("es", "alertsOn"), t("es", "alertsMuted"), t("es", "muteAlerts"), t("es", "unmuteAlerts")]).toEqual([
      "Alertas activas",
      "Alertas silenciadas",
      "Silenciar alertas",
      "Activar alertas",
    ]);
  });

  test("names a tribe with its size", () => {
    expect(t("en", "tribeOf", { count: 4 })).toBe("tribe of 4");
    expect(t("es", "tribeOf", { count: 4 })).toBe("tribu de 4");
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
