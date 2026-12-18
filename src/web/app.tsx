import { useEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import { BRAND, loadLang, saveLang, t, type Key, type Lang } from "../i18n";
import { loadMuted, saveMuted } from "../model/alerts";
import { badgesOf, labelOf, pullCount, waitingByProject } from "../model/plates";
import { contextBarOf, countStates, stateOf } from "../model/states";
import type { Apprentice } from "../model/village";
import { useAlerts } from "./alerts/useAlerts";
import { ActivityFeed, ActivityHistory } from "./chrome/ActivityLog";
import logo from "./logo.svg";
import { KeyHints } from "./chrome/KeyHints";
import { ScrubBar } from "./chrome/ScrubBar";
import { ShortcutSheet } from "./chrome/ShortcutSheet";
import { actionOf, withKey } from "./chrome/shortcuts";
import "./chrome/overlay.css";
import { useJournal } from "./chrome/useJournal";
import { colorOf } from "./skin/buildings";
import { typing, VillageCanvas } from "./skin/canvas";
import { ForgePanel } from "./workshop/ForgePanel";
import { WorkshopPanel } from "./workshop/WorkshopPanel";
import { trainTarget } from "./workshop/train";
import { useTrain } from "./workshop/useTrain";
import type { Selection } from "./workshop/useWorkshop";
import { hourOf, type Phase } from "./skin/daylight";
import { devHourReducer, parseTime, skyView } from "./skin/devhour";
import { AgentHead } from "./rail/AgentHead";
import { Rail } from "./rail/Rail";
import { stripOf } from "./rail/strip";
import { useRailWidth } from "./rail/useRailWidth";
import { agentWords } from "./rail/words";
import { AgentCard } from "./terminal/AgentCard";
import { TerminalPanel } from "./terminal/TerminalPanel";
import { useTerminalPanel } from "./terminal/useTerminalPanel";
import { usePlates } from "./usePlates";
import { escapeStep } from "./escape";
import { cycleTarget, selectionOf, type Counter } from "./cycle";
import { useVillage } from "./useVillage";

/** Stalled is a matter of silence, which no board frame announces, so the bar re-reads the clock. */
const CLOCK_MS = 30_000;

const ORB: Record<Phase, string> = { dawn: "rise", day: "sun", golden: "gold", dusk: "dusk", night: "moon" };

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
  const rail = useRailWidth();
  const [selection, setSelection] = useState<Selection | undefined>();
  const [forgeOpen, setForgeOpen] = useState(false);
  const [fromForge, setFromForge] = useState(false);
  const select = (next: Selection | undefined, via?: "forge") => {
    setForgeOpen(false);
    setFromForge(via === "forge" && next?.project !== undefined);
    setSelection(next);
  };
  const [now, setNow] = useState(() => Date.now());
  const [focus, setFocus] = useState<{ id: string; seq: number } | { project: string; seq: number } | undefined>();
  const [roofsOff, setRoofsOff] = useState(false);
  const [devHour, dev] = useReducer(devHourReducer, undefined, () => parseTime(window.location.search));
  const [scrubOpen, setScrubOpen] = useState(false);
  const [muted, setMuted] = useState(() => loadMuted(storage()));
  const [overlay, setOverlay] = useState<"sheet" | "history" | undefined>();

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const choose = (next: Lang) => {
    setLang(next);
    saveLang(storage(), next);
  };

  const village = state.status === "up" ? state.village : undefined;
  const plates = usePlates(state.status === "up");
  const sky = skyView(devHour, new Date(now));
  const { phase } = sky;
  const counts = village ? countStates(village, new Date(now)) : undefined;
  const log = useJournal(village, now, lang);
  useAlerts(village, plates, terminal.open?.apprenticeId, muted);

  const toggleMuted = () => {
    setMuted(!muted);
    saveMuted(storage(), !muted);
  };

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(timer);
  }, []);

  /** The apprentice's own panel replaces whichever was open, so the two never show different workshops. */
  const openApprentice = (apprentice: Apprentice) => {
    const next = selectionOf(apprentice);
    select(next, fromForge && next?.project === selection?.project ? "forge" : undefined);
    void terminal.select(apprentice, village ? labelOf(apprentice, village, agentWords(lang)) : apprentice.id);
    setFocus({ id: apprentice.id, seq: (focus?.seq ?? 0) + 1 });
  };
  const jump = useRef((_counter: Counter) => {});
  jump.current = (counter) => {
    if (!village) return;
    const clock = Date.now();
    setNow(clock);
    const agents = counter === "waiting" || counter === "working";
    const target = cycleTarget(counter, village, plates, new Date(clock), agents ? (focus && "id" in focus ? focus.id : undefined) : selection?.project);
    if (target?.kind === "agent") openApprentice(target.apprentice);
    if (target?.kind === "workshop") {
      terminal.close();
      select(target.selection);
      setFocus({ project: target.selection.project!, seq: (focus?.seq ?? 0) + 1 });
    }
  };
  const escape = useRef(() => {});
  escape.current = () => {
    const step = escapeStep({ overlay: overlay !== undefined, terminal: terminal.open !== undefined, panel: selection !== undefined || forgeOpen, back: fromForge && selection !== undefined });
    if (step === "overlay") setOverlay(undefined);
    if (step === "terminal") terminal.close();
    if (step === "back") openForge();
    if (step === "panel") select(undefined);
  };
  const step = useRef(() => {});
  step.current = () => dev({ kind: "step", real: hourOf(new Date()) });
  const training = useTrain(selection?.project, terminal.show);
  const trainKey = useRef((_event: KeyboardEvent) => {});
  trainKey.current = (event) => {
    const project = trainTarget({ key: event.key, repeat: event.repeat, typing: typing(event.target), selection, workshops: village?.workshops ?? [] });
    if (project !== undefined) training.train(project);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
      trainKey.current(event);
      const action = actionOf(event.key);
      if (action === "hour") step.current();
      if (action === "timeBar") setScrubOpen((open) => !open);
      if (action === "next") jump.current("waiting");
      if (action === "roofs") setRoofsOff((off) => !off);
      if (action === "sheet") setOverlay((open) => (open === "sheet" ? undefined : "sheet"));
      if (action === "close") escape.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const selected = selection && village ? village.workshops.find((w) => w.project === selection.project) : undefined;
  const panelTitle =
    selection?.project === undefined ? t(lang, "outskirtsPanel") : (selected?.name ?? selection.project);

  const waiting = counts?.waiting ?? 0;
  const working = counts?.working ?? 0;
  const ready = pullCount(plates, "ready");
  const failing = pullCount(plates, "failing");
  const panelOpen = selection !== undefined && village !== undefined && (selection.project === undefined || selected !== undefined);
  const stations = village?.workshops.filter((w) => w.inForge) ?? [];
  const forgeShown = forgeOpen && stations.length > 0;
  const railOpen = village !== undefined && (panelOpen || forgeShown || terminal.open !== undefined);
  const closeRail = () => {
    terminal.close();
    select(undefined);
  };
  function openForge() {
    terminal.close();
    select(undefined);
    setForgeOpen(true);
  }
  const waitingAt = village ? waitingByProject(village, new Date(now)) : new Map<string, number>();
  const openAgent = terminal.open?.apprenticeId === undefined ? undefined : village?.apprentices.find((a) => a.id === terminal.open?.apprenticeId);
  const railWorkshop = village?.workshops.find((w) => w.project === (openAgent?.place === "workshop" ? openAgent.project : selection?.project));
  const tribe = village && railWorkshop ? village.apprentices.filter((a) => a.place === "workshop" && a.project === railWorkshop.project) : [];

  return (
    <div className="app">
      <header className="top">
        <span className="brand">
          <img className="logo" src={logo} alt="" />
          <span className="brand-name">{BRAND}</span>
        </span>
        {village && (
          <div className="chips">
            <button className="chip" disabled={working === 0} title={t(lang, "tipNextWorking")} onClick={() => jump.current("working")}>
              <span aria-hidden="true">🔨</span>
              <b>{working}</b>
              {t(lang, "working")}
            </button>
            <button className="chip" disabled={ready === 0} title={t(lang, "tipNextReady")} onClick={() => jump.current("ready")}>
              <span aria-hidden="true">⇄</span>
              <b>{ready}</b>
              {t(lang, "readyPrs")}
            </button>
            {failing > 0 && (
              <button className="chip chip-fail" title={t(lang, "tipNextFailing")} onClick={() => jump.current("failing")}>
                <span aria-hidden="true">✕</span>
                <b>{failing}</b>
                {t(lang, "failing")}
              </button>
            )}
          </div>
        )}
        <span className="spacer" />
        <span className="chip clock" data-phase={phase} data-dev={sky.dev} title={`${t(lang, PHASE_KEY[phase])} · ${withKey(t(lang, "keyHour"), "hour")} · ${withKey(t(lang, "keyTimeBar"), "timeBar")}`}>
          <span className={`orb orb-${ORB[phase]}`} aria-hidden="true" />
          {sky.dev && <span className="dev-tag">{t(lang, "devTag")}</span>}
          <b>{sky.time}</b>
        </span>
        {village && (
          <button className="tool-button" title={t(lang, "outskirtsPanel")} onClick={() => select({})}>
            <span aria-hidden="true">⛺</span> <span className="tool-label">{t(lang, "outskirtsPanel")}</span>
          </button>
        )}
        <button className="tool-button" title={withKey(t(lang, roofsOff ? "roofsOn" : "roofsOff"), "roofs")} aria-pressed={roofsOff} onClick={() => setRoofsOff((off) => !off)}>
          <span aria-hidden="true">⌂</span> <span className="tool-label">{t(lang, roofsOff ? "roofsOn" : "roofsOff")}</span> <kbd>R</kbd>
        </button>
        <button className="tool-button" title={t(lang, muted ? "unmuteAlerts" : "muteAlerts")} aria-pressed={muted} onClick={toggleMuted}>
          <span aria-hidden="true">{muted ? "🔇" : "🔊"}</span> <span className="tool-label">{t(lang, muted ? "alertsMuted" : "alertsOn")}</span>
        </button>
        <button
          className="tool-button icon-button"
          title={t(lang, "activityTitle")}
          aria-label={t(lang, "activityTitle")}
          aria-pressed={overlay === "history"}
          onClick={() => setOverlay(overlay === "history" ? undefined : "history")}
        >
          <span aria-hidden="true">📜</span>
        </button>
        <button
          className="tool-button icon-button"
          title={withKey(t(lang, "shortcutsTitle"), "sheet")}
          aria-label={t(lang, "shortcutsTitle")}
          aria-pressed={overlay === "sheet"}
          onClick={() => setOverlay(overlay === "sheet" ? undefined : "sheet")}
        >
          ?
        </button>
        <div className="seg" role="group" aria-label={t(lang, "language")}>
          {(["en", "es"] as const).map((code) => (
            <button key={code} aria-pressed={lang === code} onClick={() => choose(code)}>
              {code.toUpperCase()}
            </button>
          ))}
        </div>
        {village && (
          <button className="primary" disabled={waiting === 0} title={withKey(t(lang, "nextWaiting"), "next")} onClick={() => jump.current("waiting")}>
            {t(lang, "nextWaiting")}
            <span className="count">{waiting}</span>
            <kbd>N</kbd>
          </button>
        )}
      </header>
      <div className="stage" data-rail={railOpen} data-resizing={rail.dragging} style={{ "--rail-width": `${rail.width}px` } as CSSProperties}>
        <main className="world">
          <VillageCanvas
            village={village}
            plates={plates}
            lang={lang}
            roofsOff={roofsOff}
            hour={devHour}
            selected={selected?.project}
            selectedApprentice={terminal.open?.apprenticeId}
            onSelect={openApprentice}
            focus={focus}
            forgeOpen={forgeShown}
            onSelectWorkshop={(workshop, via) => select(workshop ? { project: workshop.project } : undefined, via)}
            onSelectOutskirts={() => select({})}
            onSelectForge={openForge}
          />
          {(sky.dev || scrubOpen) && (
            <ScrubBar hour={sky.hour} forced={sky.dev} lang={lang} onSet={(hour) => dev({ kind: "set", hour })} onLive={() => dev({ kind: "live" })} />
          )}
          {overlay === "history" ? <ActivityHistory log={log} lang={lang} onClose={() => setOverlay(undefined)} /> : <ActivityFeed log={log} lang={lang} />}
          <KeyHints lang={lang} storage={storage()} />
          {overlay === "sheet" && <ShortcutSheet lang={lang} onClose={() => setOverlay(undefined)} />}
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
        {railOpen && village && (
          <Rail rail={rail} lang={lang}>
            {forgeShown && (
              <div className="rail-view" hidden={terminal.open !== undefined}>
                <ForgePanel
                  stations={stations}
                  marksOf={(station) => badgesOf(plates?.[station.project], waitingAt.get(station.project) ?? 0)}
                  agentsAt={(station) => village.apprentices.filter((a) => a.place === "workshop" && a.project === station.project).length}
                  lang={lang}
                  onSelect={(station) => select({ project: station.project }, "forge")}
                  onClose={closeRail}
                />
              </div>
            )}
            {panelOpen && selection && (
              <div className="rail-view" hidden={terminal.open !== undefined}>
                <WorkshopPanel
                  selection={selection}
                  title={panelTitle}
                  place={selection.project === undefined ? "camp" : selected?.inForge ? "station" : "workshop"}
                  tier={selection.project === undefined || selected?.inForge ? undefined : selected?.tier}
                  color={selected ? colorOf(selected) : undefined}
                  stateOf={(apprentice) => stateOf(apprentice, village, new Date(now))}
                  apprentices={village.apprentices.filter((a) => a.place === "workshop" && a.project === selection.project)}
                  openApprentice={terminal.open?.apprenticeId}
                  lang={lang}
                  onSelectApprentice={openApprentice}
                  onCreated={terminal.show}
                  training={selection.project === undefined ? undefined : training}
                  onBack={fromForge ? openForge : undefined}
                  onClose={closeRail}
                />
              </div>
            )}
            {terminal.open && (
              <div className="rail-view">
                <AgentHead
                  title={railWorkshop?.name ?? (openAgent ? labelOf(openAgent, village, agentWords(lang)) : terminal.open.title)}
                  color={railWorkshop ? colorOf(railWorkshop) : undefined}
                  agents={stripOf(tribe, (a) => stateOf(a, village, new Date(now)), agentWords(lang))}
                  current={terminal.open.apprenticeId}
                  lang={lang}
                  back={panelOpen ? { to: panelTitle, go: terminal.close } : undefined}
                  onSelect={(id) => {
                    const next = village.apprentices.find((a) => a.id === id);
                    if (next) openApprentice(next);
                  }}
                  onClose={closeRail}
                />
                {"window" in terminal.open ? (
                  <TerminalPanel key={terminal.open.window.id} window={terminal.open.window} lang={lang} resizing={rail.dragging} />
                ) : (
                  <AgentCard
                    reason={terminal.open.reason}
                    title={terminal.open.title}
                    agent={openAgent}
                    among={village.apprentices}
                    state={openAgent && stateOf(openAgent, village, new Date(now))}
                    bar={openAgent && contextBarOf(openAgent, village)}
                    lang={lang}
                    now={new Date(now)}
                  />
                )}
              </div>
            )}
          </Rail>
        )}
      </div>
    </div>
  );
}
