import { t, type Key, type Lang } from "../../i18n";
import type { NoTerminal } from "../../terminal/link";
import type { SessionState } from "../../model/sessionstate";
import { dotOf } from "./dot";

const MESSAGE: Record<NoTerminal, Key> = {
  "outside-tmux": "noTerminalOutsideTmux",
  elsewhere: "noTerminalElsewhere",
  ambiguous: "noTerminalAmbiguous",
};

interface Props {
  reason: NoTerminal;
  title: string;
  lang: Lang;
  state?: SessionState;
  onClose(): void;
}

export function NoTerminalPanel({ reason, title, lang, state, onClose }: Props) {
  return (
    <aside className="terminal-panel">
      <div className="terminal-head">
        <span className="terminal-dot" data-state={dotOf(state, false)} aria-hidden="true" />
        <b className="terminal-title">{title}</b>
        <span className="spacer" />
        <button className="close-button" onClick={onClose} aria-label={t(lang, "closeTerminal")}>
          ✕
        </button>
      </div>
      <p className="terminal-none" data-reason={reason}>
        {t(lang, MESSAGE[reason])}
      </p>
    </aside>
  );
}
