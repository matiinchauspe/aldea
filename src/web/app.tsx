import { useEffect, useRef, useState } from "react";
import { loadLang, saveLang, t, type Key, type Lang } from "../i18n";
import { countStates, nextWaiting } from "../model/states";
import { typing, VillageCanvas } from "./skin/canvas";
import { WorkshopPanel } from "./workshop/WorkshopPanel";
import type { Selection } from "./workshop/useWorkshop";
import { clockTime, hourOf, phaseAt, type Phase } from "./skin/daylight";
import { NoTerminalPanel } from "./terminal/NoTerminalPanel";
import { TerminalPanel } from "./terminal/TerminalPanel";
import { useTerminalPanel } from "./terminal/useTerminalPanel";
import { usePlates } from "./usePlates";
import { useTotals } from "./useTotals";
import { useVillage } from "./useVillage";

/** Stalled is a matter of silence, which no board frame announces, so the bar re-reads the clock. */
const CLOCK_MS = 30_000;

const PHASE_KEY: Record<Phase, Key> = {
  dawn: "phaseDawn",
  day: "phaseDay",
  golden: "phaseGolden",
  dusk: "phaseDusk",
  night: "phaseNight",
};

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
  const [now, setNow] = useState(() => Date.now());
  const [focus, setFocus] = useState<{ id: string; seq: number } | undefined>();

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const choose = (next: Lang) => {
    setLang(next);
    saveLang(storage(), next);
  };

  const village = state.status === "up" ? state.village : undefined;
  const totals = useTotals(state.status === "up");
  const plates = usePlates(state.status === "up");
  const phase = phaseAt(hourOf(new Date(now)));
  const counts = village ? countStates(village, new Date(now)) : undefined;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  const jump = useRef(() => {});
  jump.current = () => {
    if (!village) return;
    const clock = Date.now();
    setNow(clock);
    const next = nextWaiting(village, new Date(clock), focus?.id);
    if (next) setFocus({ id: next.id, seq: (focus?.seq ?? 0) + 1 });
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
      if (event.key === "n" || event.key === "N") jump.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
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
            <span className="chip">
              <b>{counts?.working}</b>
              {t(lang, "working")}
            </span>
            <span className="chip chip-alert" data-active={(counts?.waiting ?? 0) > 0}>
              <b>{counts?.waiting}</b>
              {t(lang, "waitingOnYou")}
            </span>
            {totals && (
              <>
                <span className="chip">
                  <b>{totals.pulls}</b>
                  {t(lang, "prs")}
                </span>
                <span className="chip">
                  <b>{totals.tickets}</b>
                  {t(lang, "ticketsCount")}
                </span>
              </>
            )}
            <button className="chip chip-button" onClick={() => jump.current()}>
              {t(lang, "nextWaiting")} <kbd>N</kbd>
            </button>
          </>
        )}
        <span className="spacer" />
        <span className="chip clock" data-phase={phase}>
          <b>{clockTime(new Date(now))}</b>
          {t(lang, PHASE_KEY[phase])}
        </span>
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
            plates={plates}
            lang={lang}
            selected={selected?.project}
            onSelect={terminal.select}
            focus={focus}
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
            onCreated={terminal.show}
            onClose={() => setSelection(undefined)}
          />
        )}
      </div>
      {terminal.open &&
        ("window" in terminal.open ? (
          <TerminalPanel
            key={terminal.open.window.id}
            window={terminal.open.window}
            title={terminal.open.title}
            lang={lang}
            onClose={terminal.close}
          />
        ) : (
          <NoTerminalPanel reason={terminal.open.reason} title={terminal.open.title} lang={lang} onClose={terminal.close} />
        ))}
    </div>
  );
}
