import { useCallback, useState, type ReactNode } from "react";
import { t, type Key, type Lang } from "../../i18n";
import type { Effort } from "../../model/notebook";
import { refusal, type ChecksState, type Pull, type PullAction } from "../../model/pulls";
import type { Source } from "../../model/source";
import { ticketCount, type Ticket, type TicketSource } from "../../model/tickets";
import type { SessionState } from "../../model/sessionstate";
import { datumOf, initialsOf, nameOf, startedOf } from "../../model/plates";
import { agentsByUrgency, foldBatons, pullsByUrgency, sourcesOf, type WorkshopSources } from "../../model/urgency";
import type { Apprentice, Tier } from "../../model/village";
import type { WorkshopPayload } from "../../server/workshop";
import type { TerminalWindow } from "../../terminal/host";
import { withKey } from "../chrome/shortcuts";
import { agentWords, STATE_KEY } from "../rail/words";
import { useShell } from "./useShell";
import type { Training } from "./useTrain";
import { useWorkshop, type Selection } from "./useWorkshop";

export type Place = "workshop" | "station" | "camp";

interface Props {
  selection: Selection;
  title: string;
  place: Place;
  tier?: Tier;
  color?: string;
  stateOf(apprentice: Apprentice): SessionState;
  apprentices: Apprentice[];
  openApprentice?: string;
  lang: Lang;
  onSelectApprentice(apprentice: Apprentice): void;
  onCreated(window: TerminalWindow, title: string): void;
  /** Absent for the Outskirts, which train no one. */
  training?: Training;
  onBack?(): void;
  onClose(): void;
}

const CHECK_KEY: Record<ChecksState, Key> = {
  pass: "checkPass",
  fail: "checkFail",
  pending: "checkPending",
  none: "checkNone",
};

const PLACE_KEY: Record<Place, Key> = { workshop: "placeWorkshop", station: "placeStation", camp: "placeCamp" };
const TIER_KEY: Record<Tier, Key> = { cabin: "tierCabin", house: "tierHouse", hall: "tierHall" };

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["day", 86_400_000],
  ["hour", 3_600_000],
  ["minute", 60_000],
];

function age(lang: Lang, ms: number): string {
  const format = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const elapsed = Date.now() - ms;
  for (const [unit, size] of UNITS) if (elapsed >= size) return format.format(-Math.floor(elapsed / size), unit);
  return format.format(0, "minute");
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section className="wp-section">
      <h3>
        {title}
        {count !== undefined && <span className="wp-count">{count}</span>}
      </h3>
      {children}
    </section>
  );
}

function countOf<T>(source: Source<T[]>): number | undefined {
  return source.status === "ok" ? source.items.length : undefined;
}

const SOURCE_KEY: Record<TicketSource, Key> = { artifacts: "sourceArtifacts", linear: "sourceLinear", github: "sourceGithub" };

const SOURCE_ICON: Record<TicketSource, ReactNode> = {
  artifacts: <path d="M3 2.5h6l2.5 2.5v8.5h-8.5zM9 2.5V5h2.5" />,
  linear: <path d="M2.5 9.5 6.5 13.5M2.5 6.5 9.5 13.5M4 3.8a6 6 0 0 1 8.2 8.4" />,
  github: <path d="M5 3v7M5 10a2 2 0 1 0 0 .01M5 3a1.5 1.5 0 1 0 0 .01M11 4.5a1.5 1.5 0 1 0 0 .01M11 6c0 3-6 1.5-6 4" />,
};

/** A glyph, so the title keeps the row's width. */
function SourceIcon({ source, lang }: { source: TicketSource; lang: Lang }) {
  const label = t(lang, SOURCE_KEY[source]);
  return (
    <svg className="wp-source" data-source={source} viewBox="0 0 16 16" width="14" height="14" role="img" aria-label={label}>
      <title>{label}</title>
      <g fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
        {SOURCE_ICON[source]}
      </g>
    </svg>
  );
}

/** `no-repo` is the one reason the server sends as a code, so it reads in the viewer's language. */
const why = (lang: Lang, reason: string) => (reason === "no-repo" ? t(lang, "shellNoRepo") : reason);

function Unavailable({ lang, reason }: { lang: Lang; reason: string }) {
  return (
    <p className="wp-unavailable" role="status">
      <b>{t(lang, "unavailable")}</b> {reason}
    </p>
  );
}

/** `none` is a source the sheet never configured, so it shows the empty line rather than an error. */
function Body<T>({
  lang,
  source,
  empty,
  children,
}: {
  lang: Lang;
  source: Source<T>;
  empty: string;
  children(items: T): ReactNode;
}) {
  if (source.status === "unavailable") return <Unavailable lang={lang} reason={why(lang, source.reason)} />;
  if (source.status === "none") return <p className="wp-empty">{empty}</p>;
  return <>{children(source.items)}</>;
}

function Baton({
  effort,
  project,
  lang,
  onCreated,
}: {
  effort: Effort;
  /** Absent in the Outskirts: a resumed agent is labelled with a project, and those batons have none. */
  project?: string;
  lang: Lang;
  onCreated(window: TerminalWindow, title: string): void;
}) {
  const [text, setText] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const load = (open: boolean) => {
    if (!open || text !== undefined) return;
    fetch(`/api/baton?file=${encodeURIComponent(effort.file)}`)
      .then((response) => response.text())
      .then(setText)
      .catch(() => setText(""));
  };
  const resume = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch("/api/apprentice", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ project, baton: effort.file }),
      });
      const body = (await response.json().catch(() => undefined)) as
        | { window?: TerminalWindow; error?: string }
        | undefined;
      if (response.ok && body?.window) onCreated(body.window, effort.title);
      else setError(body?.error ?? String(response.status));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };
  return (
    <li className="wp-effort">
      <div className="wp-effort-title">
        <b>{effort.title}</b>
        <span className="wp-age">{age(lang, effort.mtimeMs)}</span>
      </div>
      {effort.firstStep && <div className="wp-step">{effort.firstStep}</div>}
      {project !== undefined && (
        <button className="btn" disabled={busy} onClick={() => void resume()}>
          {t(lang, "resumeBaton")}
        </button>
      )}
      <details onToggle={(event) => load(event.currentTarget.open)}>
        <summary>{t(lang, "readBaton")}</summary>
        <pre className="wp-baton">{text ?? t(lang, "loading")}</pre>
      </details>
      {error && (
        <p className="wp-unavailable" role="alert">
          <b>{t(lang, "actionFailed")}</b> {error}
        </p>
      )}
    </li>
  );
}

function PullRow({
  pull,
  project,
  fragua,
  lang,
  onChanged,
}: {
  pull: Pull;
  project: string;
  fragua: boolean;
  lang: Lang;
  onChanged(): void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const run = async (action: PullAction) => {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch("/api/pull", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ project, number: pull.number, action }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => undefined)) as { error?: string } | undefined;
        setError(body?.error ?? String(response.status));
      } else onChanged();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <li className="wp-pr">
      <div className="wp-pr-title">
        <span className="wp-num">#{pull.number}</span>
        <span>{pull.title}</span>
      </div>
      <div className="wp-checks">
        <span className={`wp-${pull.checks}`}>
          {t(lang, "checks")}: {t(lang, CHECK_KEY[pull.checks])}
        </span>
        {pull.fragua !== "none" && (
          <span className={`wp-${pull.fragua}`}>
            {" · "}
            {t(lang, "fragua")}: {t(lang, CHECK_KEY[pull.fragua])}
          </span>
        )}
      </div>
      <div className="wp-actions">
        {fragua && (
          <button className="btn" disabled={busy || refusal(pull, "fragua") !== undefined} onClick={() => void run("fragua")}>
            {t(lang, "sendToFragua")}
          </button>
        )}
        {confirming ? (
          <>
            <button className="btn btn-gold" disabled={busy} onClick={() => void run("merge")}>
              {t(lang, "confirmMerge")}
            </button>
            <button className="btn" disabled={busy} onClick={() => setConfirming(false)}>
              {t(lang, "cancel")}
            </button>
          </>
        ) : (
          <button
            className={refusal(pull, "merge") === undefined ? "btn btn-gold" : "btn"}
            disabled={busy || refusal(pull, "merge") !== undefined}
            onClick={() => setConfirming(true)}
          >
            {t(lang, "mergePr")}
          </button>
        )}
        <a className="btn" href={pull.url} target="_blank" rel="noreferrer">
          {t(lang, "openInGithub")} ↗
        </a>
      </div>
      {error && (
        <p className="wp-unavailable" role="alert">
          <b>{t(lang, "actionFailed")}</b> {error}
        </p>
      )}
    </li>
  );
}

function TicketRow({
  ticket,
  project,
  agent,
  lang,
  onCreated,
  onOpen,
}: {
  ticket: Ticket;
  project: string;
  agent?: { apprentice: Apprentice; state: SessionState };
  lang: Lang;
  onCreated(window: TerminalWindow, title: string): void;
  onOpen(apprentice: Apprentice): void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const create = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch("/api/apprentice", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ project, ticket: ticket.id }),
      });
      const body = (await response.json().catch(() => undefined)) as
        | { window?: TerminalWindow; error?: string }
        | undefined;
      if (response.ok && body?.window) onCreated(body.window, ticket.id);
      else setError(body?.error ?? String(response.status));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="wp-ticket">
      <span className="wp-ticket-title">
        {ticket.url ? (
          <a href={ticket.url} target="_blank" rel="noreferrer">
            {ticket.title}
          </a>
        ) : (
          ticket.title
        )}
      </span>
      <span className="wp-ticket-meta">
        <SourceIcon source={ticket.source} lang={lang} />
        <span className="wp-ticket-id">{ticket.id}</span>
      </span>
      {agent ? (
        <span className="wp-ticket-action wp-ticket-agent">
          <span className={`wp-state wp-state-${agent.state}`}>{t(lang, STATE_KEY[agent.state])}</span>
          <button className="btn" onClick={() => onOpen(agent.apprentice)}>
            {t(lang, "openAgent")}
          </button>
        </span>
      ) : (
        <button className="btn wp-ticket-action" disabled={busy} onClick={() => void create()}>
          {t(lang, "delegate")}
        </button>
      )}
      {error && (
        <p className="wp-unavailable" role="alert">
          <b>{t(lang, "actionFailed")}</b> {error}
        </p>
      )}
    </li>
  );
}

const NOT_READY: Record<"workspace" | "tmux", Key> = { workspace: "trainNoWorkspace", tmux: "trainNoTmux" };

function TrainButton({ project, training, lang }: { project: string; training: Training; lang: Lang }) {
  const { readiness, busy, error, train } = training;
  const why = readiness?.ready === false ? t(lang, NOT_READY[readiness.reason]) : undefined;
  return (
    <>
      <button className="btn btn-gold" disabled={busy || readiness?.ready !== true} title={why ?? withKey(t(lang, "trainAgent"), "train")} onClick={() => train(project)}>
        {t(lang, "trainAgent")} <kbd>A</kbd>
      </button>
      {why && (
        <p className="wp-train-why" role="status">
          {why}
        </p>
      )}
      {error && (
        <p className="wp-unavailable wp-train-why" role="alert">
          <b>{t(lang, "actionFailed")}</b> {error}
        </p>
      )}
    </>
  );
}

export function RepoLink({ sources, lang }: { sources: WorkshopSources | undefined; lang: Lang }) {
  if (sources?.github === undefined) return null;
  return (
    <a className="btn" href={`https://github.com/${sources.github}`} target="_blank" rel="noreferrer">
      {t(lang, "repoOnGithub")} ↗
    </a>
  );
}

function ShellButton({ project, name, lang, onOpened }: { project: string; name: string; lang: Lang; onOpened(window: TerminalWindow, title: string): void }) {
  const opened = useCallback((window: TerminalWindow) => onOpened(window, t(lang, "shellTitle", { name })), [onOpened, lang, name]);
  const { dir, busy, error, open } = useShell(project, opened);
  const lost = dir !== undefined && "reason" in dir;
  return (
    <>
      <button className="btn" disabled={busy || dir === undefined || lost} title={dir && "cwd" in dir ? dir.cwd : undefined} onClick={open}>
        <span aria-hidden="true">›_</span> {t(lang, "openShell")}
      </button>
      {lost && (
        <p className="wp-train-why" role="status">
          {t(lang, "shellNoRepo")}
        </p>
      )}
      {error && (
        <p className="wp-unavailable wp-train-why" role="alert">
          <b>{t(lang, "actionFailed")}</b> {error}
        </p>
      )}
    </>
  );
}

function ApprenticeRow({
  apprentice,
  among,
  state,
  open,
  color,
  lang,
  onSelect,
}: {
  apprentice: Apprentice;
  among: readonly Apprentice[];
  state: SessionState;
  open: boolean;
  color?: string;
  lang: Lang;
  onSelect(apprentice: Apprentice): void;
}) {
  const words = agentWords(lang);
  const name = nameOf(apprentice, among);
  const datum = [datumOf(apprentice, state, words, new Date()), startedOf(apprentice, words)].filter((part) => part !== undefined).join(" · ");
  return (
    <li>
      <button className="wp-apprentice" data-state={state} aria-current={open || undefined} onClick={() => onSelect(apprentice)}>
        <span className="wp-avatar" style={{ background: color ?? "#8a8178" }} aria-hidden="true">
          {initialsOf(apprentice, name)}
        </span>
        <span className="wp-apprentice-name">
          <b>{name}</b>
          {datum !== "" && <small>{datum}</small>}
        </span>
        <span className={`wp-state wp-state-${state}`}>{t(lang, STATE_KEY[state])}</span>
      </button>
    </li>
  );
}

function Panel({
  payload,
  apprentices,
  openApprentice,
  color,
  lang,
  stateOf,
  onSelectApprentice,
  onCreated,
  onChanged,
}: Omit<Props, "selection" | "title" | "place" | "tier" | "training" | "onClose"> & { payload: WorkshopPayload; onChanged(): void }) {
  const { notebook } = payload;
  const agents = agentsByUrgency(apprentices, stateOf);
  const notebookSection = (
    <Section title={t(lang, "notebook")}>
      <div className="wp-notebook">
        <Body lang={lang} source={notebook.efforts} empty={t(lang, "noEfforts")}>
          {(efforts) => {
            const { newest, older } = foldBatons(efforts);
            if (newest === undefined) return <p className="wp-empty">{t(lang, "noEfforts")}</p>;
            const baton = (effort: Effort) => (
              <Baton key={effort.file} effort={effort} project={payload.project} lang={lang} onCreated={onCreated} />
            );
            return (
              <>
                <ul>{baton(newest)}</ul>
                {older.length > 0 && (
                  <details className="wp-older">
                    <summary>{t(lang, "olderBatons", { count: older.length })}</summary>
                    <ul>{older.map(baton)}</ul>
                  </details>
                )}
              </>
            );
          }}
        </Body>
        {payload.project !== undefined && (
          <>
            <div className="wp-kv">
              {t(lang, "nextTicket")}:{" "}
              <Body lang={lang} source={notebook.next} empty={t(lang, "noNextTicket")}>
                {(next) =>
                  next ? (
                    <b>
                      {next.feature} #{next.number} {next.title}
                    </b>
                  ) : (
                    <span className="wp-empty">{t(lang, "noNextTicket")}</span>
                  )
                }
              </Body>
            </div>
            <div className="wp-kv">
              {t(lang, "lastActivity")}:{" "}
              {notebook.lastActivity ? (
                <b>
                  {age(lang, Date.parse(notebook.lastActivity.ts))}
                  {notebook.lastActivity.ticket && ` · ${notebook.lastActivity.ticket}`}
                </b>
              ) : (
                <span className="wp-empty">{t(lang, "noActivity")}</span>
              )}
            </div>
          </>
        )}
      </div>
    </Section>
  );
  if (payload.project === undefined) return notebookSection;
  return (
    <>
      <Section title={t(lang, "apprenticesHeading")} count={agents.length}>
        {agents.length === 0 ? (
          <p className="wp-empty">{t(lang, "noApprentices")}</p>
        ) : (
          <ul>
            {agents.map((apprentice) => (
              <ApprenticeRow
                key={apprentice.id}
                apprentice={apprentice}
                among={agents}
                state={stateOf(apprentice)}
                open={apprentice.id === openApprentice}
                color={color}
                lang={lang}
                onSelect={onSelectApprentice}
              />
            ))}
          </ul>
        )}
      </Section>
      <Section title={t(lang, "pullRequests")} count={countOf(payload.pulls)}>
        <Body lang={lang} source={payload.pulls} empty={t(lang, "noPullRequests")}>
          {(pulls) =>
            pulls.length === 0 ? (
              <p className="wp-empty">{t(lang, "noPullRequests")}</p>
            ) : (
              <ul>
                {pullsByUrgency(pulls).map((pull) => (
                  <PullRow key={pull.number} pull={pull} project={payload.project!} fragua={payload.fragua} lang={lang} onChanged={onChanged} />
                ))}
              </ul>
            )
          }
        </Body>
      </Section>
      <Section title={t(lang, "tickets")} count={ticketCount(payload.tickets)}>
        {payload.tickets.unavailable.map(({ source, reason }) => (
          <Unavailable key={source} lang={lang} reason={`${t(lang, SOURCE_KEY[source])}: ${why(lang, reason)}`} />
        ))}
        {payload.tickets.items.length === 0 ? (
          payload.tickets.unavailable.length === 0 && <p className="wp-empty">{t(lang, "noTickets")}</p>
        ) : (
          <ul>
            {payload.tickets.items.map((ticket) => {
              const apprentice = apprentices.find((a) => a.id === ticket.agent);
              return (
                <TicketRow
                  key={ticket.id}
                  ticket={ticket}
                  project={payload.project!}
                  agent={apprentice && { apprentice, state: stateOf(apprentice) }}
                  lang={lang}
                  onCreated={onCreated}
                  onOpen={onSelectApprentice}
                />
              );
            })}
          </ul>
        )}
      </Section>
      {notebookSection}
    </>
  );
}

export function WorkshopPanel({
  selection,
  title,
  place,
  tier,
  color,
  stateOf,
  apprentices,
  openApprentice,
  lang,
  onSelectApprentice,
  onCreated,
  training,
  onBack,
  onClose,
}: Props) {
  const labels = apprentices.flatMap((a) => (a.ticket === undefined ? [] : [`${a.id}=${a.ticket}`])).sort().join(" ");
  const { state, refresh } = useWorkshop(selection, labels);
  const sources =
    state.status === "ready" && state.payload.sources !== undefined
      ? sourcesOf(state.payload.sources, { artifacts: t(lang, "sourceArtifacts"), github: t(lang, "sourceGithub"), linear: t(lang, "sourceLinear") })
      : undefined;
  return (
    <div className="workshop-panel" aria-label={title} role="region">
      <header className="wp-head">
        <div className="wp-title">
          {color && <span className="wp-swatch" style={{ background: color }} aria-hidden="true" />}
          <h2>{title}</h2>
        </div>
        <div className="wp-place">
          {t(lang, PLACE_KEY[place])}
          {tier && ` · ${t(lang, TIER_KEY[tier])}`}
          {place !== "camp" && apprentices.length > 0 && ` · ${t(lang, "tribeOf", { count: apprentices.length })}`}
        </div>
        {sources?.short && (
          <div className="wp-sources" title={sources.full}>
            {sources.short}
          </div>
        )}
        <div className="wp-tools">
          {onBack && (
            <button className="btn" onClick={onBack}>
              {t(lang, "backToForge")}
            </button>
          )}
          {training && selection.project !== undefined && <TrainButton project={selection.project} training={training} lang={lang} />}
          {selection.project !== undefined && <ShellButton project={selection.project} name={title} lang={lang} onOpened={onCreated} />}
          <RepoLink sources={state.status === "ready" ? state.payload.sources : undefined} lang={lang} />
          <button className="btn" onClick={refresh}>
            ↻ {t(lang, "refresh")}
          </button>
        </div>
        <button className="close-button" onClick={onClose} aria-label={t(lang, "closePanel")}>
          ✕
        </button>
      </header>
      {state.status === "loading" && <p className="wp-empty wp-pad">{t(lang, "loading")}</p>}
      {state.status === "error" && (
        <div className="wp-pad">
          <Unavailable lang={lang} reason="aldea" />
        </div>
      )}
      {state.status === "ready" && (
        <Panel
          payload={state.payload}
          apprentices={apprentices}
          openApprentice={openApprentice}
          color={color}
          lang={lang}
          stateOf={stateOf}
          onSelectApprentice={onSelectApprentice}
          onCreated={onCreated}
          onChanged={refresh}
        />
      )}
    </div>
  );
}
