import { useEffect, useState } from "react";
import { loadLang, saveLang, t, type Lang } from "../i18n";
import { VillageCanvas } from "./skin/canvas";
import { WorkshopPanel } from "./workshop/WorkshopPanel";
import type { Selection } from "./workshop/useWorkshop";
import { TerminalPanel } from "./terminal/TerminalPanel";
import { useTerminalPanel } from "./terminal/useTerminalPanel";
import { useVillage } from "./useVillage";

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

export function App() {
  const [lang, setLang] = useState<Lang>(() => loadLang(storage()));
  const state = useVillage();
  const terminal = useTerminalPanel();
  const [selection, setSelection] = useState<Selection | undefined>();

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const choose = (next: Lang) => {
    setLang(next);
    saveLang(storage(), next);
  };

  const village = state.status === "up" ? state.village : undefined;
  const selected = selection && village ? village.workshops.find((w) => w.project === selection.project) : undefined;
  const panelTitle =
    selection?.project === undefined ? t(lang, "outskirtsPanel") : (selected?.name ?? selection.project);

  return (
    <div className="app">
      <header className="top">
        <span className="brand">Aldea</span>
        {village && (
          <>
            <span className="chip">
              <b>{village.workshops.length}</b>
              {t(lang, "workshops")}
            </span>
            <span className="chip">
              <b>{village.apprentices.length}</b>
              {t(lang, "apprentices")}
            </span>
          </>
        )}
        <span className="spacer" />
        {village && (
          <button className="chip chip-button" onClick={() => setSelection({})}>
            {t(lang, "outskirtsPanel")}
          </button>
        )}
        <div className="seg" role="group" aria-label={t(lang, "language")}>
          {(["en", "es"] as const).map((code) => (
            <button key={code} aria-pressed={lang === code} onClick={() => choose(code)}>
              {code.toUpperCase()}
            </button>
          ))}
        </div>
      </header>
      <div className="stage">
        <main className="world">
          <VillageCanvas
            village={village}
            lang={lang}
            selected={selected?.project}
            onSelect={terminal.select}
            onSelectWorkshop={(workshop) => setSelection(workshop ? { project: workshop.project } : undefined)}
          />
          {state.status === "up" && state.sheetError && (
            <div className="sheet-error" role="alert">
              <b>{t(lang, "sheetProblem")}</b>
              <span>
                {state.sheetError.line !== undefined && `${t(lang, "sheetLine")} ${state.sheetError.line}: `}
                {state.sheetError.message}
              </span>
            </div>
          )}
          {state.status === "connecting" && (
            <div className="notice">
              <p>{t(lang, "connecting")}</p>
            </div>
          )}
          {state.status === "down" && (
            <div className="notice">
              <h2>{t(lang, "tenazaDownTitle")}</h2>
              <p>{t(lang, "tenazaDownHint")}</p>
            </div>
          )}
          {village && village.apprentices.length === 0 && (
            <div className="notice">
              <h2>{t(lang, "emptyTitle")}</h2>
              <p>{t(lang, "emptyHint")}</p>
            </div>
          )}
        </main>
        {selection && village && (selection.project === undefined || selected) && (
          <WorkshopPanel
            selection={selection}
            title={panelTitle}
            apprentices={village.apprentices.filter((a) => a.place === "workshop" && a.project === selection.project)}
            lang={lang}
            onSelectApprentice={terminal.select}
            onClose={() => setSelection(undefined)}
          />
        )}
      </div>
      {terminal.open && (
        <TerminalPanel
          key={terminal.open.window.id}
          window={terminal.open.window}
          title={terminal.open.title}
          lang={lang}
          onClose={terminal.close}
        />
      )}
    </div>
  );
}
