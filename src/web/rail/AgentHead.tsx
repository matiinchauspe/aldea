import { t, type Lang } from "../../i18n";
import type { StripEntry } from "./strip";

interface Props {
  title: string;
  color?: string;
  agents: StripEntry[];
  /** The agent whose view is open; none when the window is a shell or a fresh agent the board has not listed. */
  current?: string;
  lang: Lang;
  /** Absent where no panel stands behind this one, as for an agent in the Square. */
  back?: { to: string; go(): void };
  onSelect(id: string): void;
  onClose(): void;
}

export function AgentHead({ title, color, agents, current, lang, back, onSelect, onClose }: Props) {
  return (
    <header className="agent-head">
      <div className="agent-head-top">
        {back && (
          <button className="btn" onClick={back.go}>
            {t(lang, "backTo", { place: back.to })}
          </button>
        )}
        <span className="agent-head-workshop">
          {color && <span className="wp-swatch" style={{ background: color }} aria-hidden="true" />}
          <b>{title}</b>
        </span>
        <button className="close-button" onClick={onClose} aria-label={t(lang, "closePanel")}>
          ✕
        </button>
      </div>
      {agents.length > 0 && (
        <ul className="agent-strip" aria-label={t(lang, "agentStrip")}>
          {agents.map((agent) => (
            <li key={agent.id}>
              <button className="agent-tab" aria-current={agent.id === current || undefined} onClick={() => onSelect(agent.id)}>
                <span className="terminal-dot" data-state={agent.dot} aria-hidden="true" />
                {agent.name}
              </button>
            </li>
          ))}
        </ul>
      )}
    </header>
  );
}
