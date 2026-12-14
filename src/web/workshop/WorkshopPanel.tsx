import { useState, type ReactNode } from "react";
import { t, type Key, type Lang } from "../../i18n";
import type { Effort } from "../../model/notebook";
import { refusal, type ChecksState, type Pull, type PullAction } from "../../model/pulls";
import type { Source } from "../../model/source";
import type { Ticket } from "../../model/tickets";
import type { Apprentice } from "../../model/village";
import type { WorkshopPayload } from "../../server/workshop";
import type { TerminalWindow } from "../../terminal/host";
import { useWorkshop, type Selection } from "./useWorkshop";

interface Props {
  selection: Selection;
  title: string;
  apprentices: Apprentice[];
  lang: Lang;
  onSelectApprentice(apprentice: Apprentice): void;
  onCreated(window: TerminalWindow, title: string): void;
  onClose(): void;
}

const CHECK_KEY: Record<ChecksState, Key> = {
  pass: "checkPass",
  fail: "checkFail",
  pending: "checkPending",
  none: "checkNone",
};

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

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="wp-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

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
  if (source.status === "unavailable") return <Unavailable lang={lang} reason={source.reason} />;
  if (source.status === "none") return <p className="wp-empty">{empty}</p>;
  return <>{children(source.items)}</>;
}

function Baton({ effort, lang }: { effort: Effort; lang: Lang }) {
  const [text, setText] = useState<string | undefined>();
  const load = (open: boolean) => {
    if (!open || text !== undefined) return;
    fetch(`/api/baton?file=${encodeURIComponent(effort.file)}`)
      .then((response) => response.text())
      .then(setText)
      .catch(() => setText(""));
  };
  return (
    <li className="wp-effort">
      <div className="wp-effort-title">
        <b>{effort.title}</b>
        <span className="wp-age">{age(lang, effort.mtimeMs)}</span>
      </div>
      {effort.firstStep && <div className="wp-step">{effort.firstStep}</div>}
      <details onToggle={(event) => load(event.currentTarget.open)}>
        <summary>{t(lang, "readBaton")}</summary>
        <pre className="wp-baton">{text ?? t(lang, "loading")}</pre>
      </details>
    </li>
  );
}

function PullRow({
  pull,
  project,
  lang,
  onChanged,
}: {
  pull: Pull;
  project: string;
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
      <span>
        #{pull.number} {pull.title}
      </span>
      <span className={`wp-check wp-${pull.checks}`}>
        {t(lang, "checks")}: {t(lang, CHECK_KEY[pull.checks])}
      </span>
      {pull.fragua !== "none" && (
        <span className={`wp-check wp-${pull.fragua}`}>
          {t(lang, "fragua")}: {t(lang, CHECK_KEY[pull.fragua])}
        </span>
      )}
      <span className="wp-actions">
        <button disabled={busy || refusal(pull, "fragua") !== undefined} onClick={() => void run("fragua")}>
          {t(lang, "sendToFragua")}
        </button>
        {confirming ? (
          <>
            <button disabled={busy} onClick={() => void run("merge")}>
              {t(lang, "confirmMerge")}
            </button>
            <button disabled={busy} onClick={() => setConfirming(false)}>
              {t(lang, "cancel")}
            </button>
          </>
        ) : (
          <button disabled={busy || refusal(pull, "merge") !== undefined} onClick={() => setConfirming(true)}>
            {t(lang, "mergePr")}
          </button>
        )}
        <a href={pull.url} target="_blank" rel="noreferrer">
          {t(lang, "openInGithub")}
        </a>
      </span>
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
  lang,
  onCreated,
}: {
  ticket: Ticket;
  project: string;
  lang: Lang;
  onCreated(window: TerminalWindow, title: string): void;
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
    <li>
      <code>{ticket.id}</code>{" "}
      {ticket.url ? (
        <a href={ticket.url} target="_blank" rel="noreferrer">
          {ticket.title}
        </a>
      ) : (
        ticket.title
      )}{" "}
      <button disabled={busy} onClick={() => void create()}>
        {t(lang, "createApprentice")}
      </button>
      {error && (
        <p className="wp-unavailable" role="alert">
          <b>{t(lang, "actionFailed")}</b> {error}
        </p>
      )}
    </li>
  );
}

function Panel({
  payload,
  apprentices,
  lang,
  onSelectApprentice,
  onCreated,
  onChanged,
}: Omit<Props, "selection" | "title" | "onClose"> & { payload: WorkshopPayload; onChanged(): void }) {
  const { notebook } = payload;
  return (
    <div className="wp-columns">
      <Section title={t(lang, "notebook")}>
        <h4>{t(lang, "openEfforts")}</h4>
        <Body lang={lang} source={notebook.efforts} empty={t(lang, "noEfforts")}>
          {(efforts) =>
            efforts.length === 0 ? (
              <p className="wp-empty">{t(lang, "noEfforts")}</p>
            ) : (
              <ul>
                {efforts.map((effort) => (
                  <Baton key={effort.file} effort={effort} lang={lang} />
                ))}
              </ul>
            )
          }
        </Body>
        {payload.project !== undefined && (
          <>
            <h4>{t(lang, "nextTicket")}</h4>
            <Body lang={lang} source={notebook.next} empty={t(lang, "noNextTicket")}>
              {(next) =>
                next ? (
                  <p>
                    <code>
                      {next.feature} #{next.number}
                    </code>{" "}
                    {next.title}
                  </p>
                ) : (
                  <p className="wp-empty">{t(lang, "noNextTicket")}</p>
                )
              }
            </Body>
            <h4>{t(lang, "lastActivity")}</h4>
            {notebook.lastActivity ? (
              <p>
                {age(lang, Date.parse(notebook.lastActivity.ts))}
                {notebook.lastActivity.ticket && <code> {notebook.lastActivity.ticket}</code>}
              </p>
            ) : (
              <p className="wp-empty">{t(lang, "noActivity")}</p>
            )}
          </>
        )}
      </Section>
      {payload.project !== undefined && (
        <>
          <Section title={t(lang, "tickets")}>
            <Body lang={lang} source={payload.tickets} empty={t(lang, "noTickets")}>
              {(tickets) =>
                tickets.length === 0 ? (
                  <p className="wp-empty">{t(lang, "noTickets")}</p>
                ) : (
                  <ul>
                    {tickets.map((ticket) => (
                      <TicketRow key={ticket.id} ticket={ticket} project={payload.project!} lang={lang} onCreated={onCreated} />
                    ))}
                  </ul>
                )
              }
            </Body>
          </Section>
          <Section title={t(lang, "pullRequests")}>
            <Body lang={lang} source={payload.pulls} empty={t(lang, "noPullRequests")}>
              {(pulls) =>
                pulls.length === 0 ? (
                  <p className="wp-empty">{t(lang, "noPullRequests")}</p>
                ) : (
                  <ul>
                    {pulls.map((pull) => (
                      <PullRow key={pull.number} pull={pull} project={payload.project!} lang={lang} onChanged={onChanged} />
                    ))}
                  </ul>
                )
              }
            </Body>
          </Section>
          <Section title={t(lang, "apprenticesHeading")}>
            {apprentices.length === 0 ? (
              <p className="wp-empty">{t(lang, "noApprentices")}</p>
            ) : (
              <ul>
                {apprentices.map((apprentice) => (
                  <li key={apprentice.id}>
                    <button className="wp-link" onClick={() => onSelectApprentice(apprentice)}>
                      {apprentice.nameplate}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}
    </div>
  );
}

export function WorkshopPanel({ selection, title, apprentices, lang, onSelectApprentice, onCreated, onClose }: Props) {
  const { state, refresh } = useWorkshop(selection);
  return (
    <section className="workshop-panel" aria-label={title}>
      <div className="wp-head">
        <b>{title}</b>
        <span className="spacer" />
        <button onClick={refresh}>{t(lang, "refresh")}</button>
        <button onClick={onClose} aria-label={t(lang, "closePanel")}>
          ×
        </button>
      </div>
      <div className="wp-body">
        {state.status === "loading" && <p className="wp-empty">{t(lang, "loading")}</p>}
        {state.status === "error" && <Unavailable lang={lang} reason="aldea" />}
        {state.status === "ready" && (
          <Panel
            payload={state.payload}
            apprentices={apprentices}
            lang={lang}
            onSelectApprentice={onSelectApprentice}
            onCreated={onCreated}
            onChanged={refresh}
          />
        )}
      </div>
    </section>
  );
}
