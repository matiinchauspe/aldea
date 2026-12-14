const en = {
  townSquare: "Town Square",
  forge: "The Forge",
  outskirts: "Outskirts",
  villageSubtitle: "Workshop village",
  roofsOff: "Roofs off",
  roofsOn: "Roofs on",
  sheetProblem: "The workshop sheet has a problem",
  sheetLine: "line",
  connecting: "Connecting to aldea…",
  tenazaDownTitle: "Tenaza is not running",
  tenazaDownHint: "aldea draws the sessions Tenaza reports. Start the Tenaza daemon and the village appears.",
  emptyTitle: "No live sessions",
  emptyHint: "The village fills in as agent sessions start.",
  workshops: "workshops",
  apprentices: "apprentices",
  language: "Language",
  closeTerminal: "Close terminal",
  terminalKeys: "Terminal keys",
  terminalEnded: "This terminal ended.",
} as const;

export type Lang = "en" | "es";
export type Key = keyof typeof en;

const es: Record<Key, string> = {
  townSquare: "Plaza",
  forge: "La Herrería",
  outskirts: "Afueras",
  villageSubtitle: "Aldea de talleres",
  roofsOff: "Sin techos",
  roofsOn: "Con techos",
  sheetProblem: "La hoja de talleres tiene un problema",
  sheetLine: "línea",
  connecting: "Conectando con aldea…",
  tenazaDownTitle: "Tenaza no está corriendo",
  tenazaDownHint: "aldea dibuja las sesiones que reporta Tenaza. Levantá el daemon de Tenaza y aparece la aldea.",
  emptyTitle: "No hay sesiones vivas",
  emptyHint: "La aldea se puebla a medida que arrancan sesiones de agentes.",
  workshops: "talleres",
  apprentices: "aprendices",
  language: "Idioma",
  closeTerminal: "Cerrar terminal",
  terminalKeys: "Teclas de la terminal",
  terminalEnded: "Esta terminal terminó.",
};

export const dictionary: Record<Lang, Record<Key, string>> = { en, es };

export const LANG_STORAGE_KEY = "aldea.lang";

export function t(lang: Lang, key: Key): string {
  return dictionary[lang][key];
}

export function parseLang(raw: string | null | undefined): Lang {
  return raw === "es" ? "es" : "en";
}

/** `storage` is injected because the browser may deny `localStorage`, and the choice must still apply. */
export function loadLang(storage: Pick<Storage, "getItem"> | undefined): Lang {
  try {
    return parseLang(storage?.getItem(LANG_STORAGE_KEY));
  } catch {
    return "en";
  }
}

export function saveLang(storage: Pick<Storage, "setItem"> | undefined, lang: Lang): void {
  try {
    storage?.setItem(LANG_STORAGE_KEY, lang);
  } catch {
    // The switch still works for this page load without persistence.
  }
}
