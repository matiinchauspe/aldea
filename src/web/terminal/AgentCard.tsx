import { t, type Key, type Lang } from "../../i18n";
import { datumOf, nameOf, startedOf } from "../../model/plates";
import type { SessionState } from "../../model/sessionstate";
import type { ContextBar } from "../../model/states";
import type { Apprentice } from "../../model/village";
import type { NoTerminal } from "../../terminal/link";
import { Cells } from "../chrome/HoverTip";
import { agentWords, STATE_KEY } from "../rail/words";

const MESSAGE: Record<NoTerminal, Key> = {
  "outside-tmux": "noTerminalOutsideTmux",
  elsewhere: "noTerminalElsewhere",
  ambiguous: "noTerminalAmbiguous",
};

interface Props {
  reason: NoTerminal;
  title: string;
  agent?: Apprentice;
  among: readonly Apprentice[];
  state?: SessionState;
  bar?: ContextBar;
  lang: Lang;
  now: Date;
}

export function AgentCard({ reason, title, agent, among, state, bar, lang, now }: Props) {
  const words = agentWords(lang);
  const datum = agent && state ? datumOf(agent, state, words, now) : undefined;
  const since = agent && startedOf(agent, words);
  return (
    <div className="agent-card">
      <div className="agent-card-name">
        <b>{agent ? nameOf(agent, among) : title}</b>
        {state && <span className={`wp-state wp-state-${state}`}>{t(lang, STATE_KEY[state])}</span>}
      </div>
      {datum && <p className="agent-card-datum">{datum}</p>}
      {since && <p className="agent-card-datum">{since}</p>}
      {bar && (
        <div className="agent-card-bar">
          <Cells track={bar.track} />
          {bar.label}
        </div>
      )}
      <p className="terminal-none" data-reason={reason}>
        {t(lang, MESSAGE[reason])}
      </p>
    </div>
  );
}
