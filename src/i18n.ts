const en = {
  townSquare: "Town Square",
  forge: "The Forge",
  market: "Market",
  outskirts: "Outskirts",
  grove: "Grove",
  quarry: "Quarry",
  lake: "Lake",
  road: "Road",
  villageSubtitle: "Workshop village",
  roofsOff: "Roofs off",
  roofsOn: "Roofs on",
  zoom: "Zoom",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  zoomFit: "Fit the village",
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
  notebook: "Notebook",
  openEfforts: "Open efforts",
  noEfforts: "No open efforts",
  readBaton: "Read the baton",
  nextTicket: "Next takeable ticket",
  noNextTicket: "None",
  lastActivity: "Last agent activity",
  noActivity: "None recorded",
  tickets: "Tickets",
  noTickets: "No open tickets",
  pullRequests: "Pull requests",
  noPullRequests: "No open PRs",
  checks: "Checks",
  fragua: "Fragua",
  checkPass: "pass",
  checkFail: "fail",
  checkPending: "pending",
  checkNone: "none",
  sendToFragua: "Send to Fragua",
  createApprentice: "+ Create apprentice",
  mergePr: "Merge",
  confirmMerge: "Confirm merge",
  cancel: "Cancel",
  openInGithub: "Open in GitHub",
  actionFailed: "Action failed:",
  apprenticesHeading: "Apprentices",
  noApprentices: "No live apprentices",
  refresh: "Refresh",
  closePanel: "Close panel",
  unavailable: "Unavailable",
  outskirtsPanel: "Outskirts",
  loading: "Loading…",
  working: "working",
  waitingOnYou: "waiting on you",
  prs: "PRs",
  ticketsCount: "tickets",
  nextWaiting: "Next waiting",
  noLabelYet: "no label yet…",
  phaseDawn: "Dawn",
  phaseDay: "Day",
  phaseGolden: "Golden hour",
  phaseDusk: "Dusk",
  phaseNight: "Night",
  noTerminalOutsideTmux: "I run outside tmux, so aldea has no terminal of mine to show. Open me where you started me.",
  noTerminalElsewhere: "I run in tmux, but not in aldea's own session. Move my window into the `aldea` session, or open it where it is.",
  noTerminalAmbiguous: "Another window shares my directory, so aldea cannot tell which of them is mine.",
} as const;

export type Lang = "en" | "es";
export type Key = keyof typeof en;

const es: Record<Key, string> = {
  townSquare: "Plaza",
  forge: "La Herrería",
  market: "Mercado",
  outskirts: "Afueras",
  grove: "Arboleda",
  quarry: "Cantera",
  lake: "Lago",
  road: "Camino",
  villageSubtitle: "Aldea de talleres",
  roofsOff: "Sin techos",
  roofsOn: "Con techos",
  zoom: "Zoom",
  zoomIn: "Acercar",
  zoomOut: "Alejar",
  zoomFit: "Ver toda la aldea",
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
  notebook: "Cuaderno",
  openEfforts: "Esfuerzos abiertos",
  noEfforts: "No hay esfuerzos abiertos",
  readBaton: "Leer el testimonio",
  nextTicket: "Próximo ticket tomable",
  noNextTicket: "Ninguno",
  lastActivity: "Última actividad de agentes",
  noActivity: "Sin registro",
  tickets: "Tickets",
  noTickets: "No hay tickets abiertos",
  pullRequests: "Pull requests",
  noPullRequests: "No hay PRs abiertos",
  checks: "Checks",
  fragua: "Fragua",
  checkPass: "ok",
  checkFail: "falla",
  checkPending: "pendiente",
  checkNone: "sin checks",
  sendToFragua: "Enviar a Fragua",
  createApprentice: "+ Crear aprendiz",
  mergePr: "Mergear",
  confirmMerge: "Confirmar merge",
  cancel: "Cancelar",
  openInGithub: "Abrir en GitHub",
  actionFailed: "La acción falló:",
  apprenticesHeading: "Aprendices",
  noApprentices: "No hay aprendices vivos",
  refresh: "Actualizar",
  closePanel: "Cerrar panel",
  unavailable: "No disponible",
  outskirtsPanel: "Afueras",
  loading: "Cargando…",
  working: "trabajando",
  waitingOnYou: "te esperan",
  prs: "PRs",
  ticketsCount: "tickets",
  nextWaiting: "Próximo en espera",
  noLabelYet: "sin etiqueta aún…",
  phaseDawn: "Amanecer",
  phaseDay: "Día",
  phaseGolden: "Hora dorada",
  phaseDusk: "Atardecer",
  phaseNight: "Noche",
  noTerminalOutsideTmux: "Corro fuera de tmux, así que aldea no tiene una terminal mía para mostrar. Abrime donde me arrancaste.",
  noTerminalElsewhere: "Corro en tmux, pero no en la sesión propia de aldea. Mové mi ventana a la sesión `aldea`, o abrila donde está.",
  noTerminalAmbiguous: "Otra ventana comparte mi directorio, así que aldea no sabe cuál de ellas es la mía.",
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
