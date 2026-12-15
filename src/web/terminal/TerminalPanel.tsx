import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef, useState } from "react";
import { t, type Lang } from "../../i18n";
import type { TerminalWindow } from "../../terminal/host";
import { KEYS } from "../../terminal/keys";
import { resizeMessage } from "../../terminal/protocol";
import type { SessionState } from "../../model/sessionstate";
import { dotOf } from "./dot";

interface Props {
  window: TerminalWindow;
  title: string;
  lang: Lang;
  /** The session's state on the board, so the dot follows it while the terminal is open. */
  state?: SessionState;
  onClose(): void;
}

export function TerminalPanel({ window: target, title, lang, state, onClose }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const socket = useRef<WebSocket | undefined>(undefined);
  const term = useRef<Terminal | undefined>(undefined);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    setEnded(false);
    const terminal = new Terminal({ fontSize: 13, cursorBlink: true, theme: { background: "#0f0d0c", foreground: "#e2ddd5" } });
    const fit = new FitAddon();
    terminal.loadAddon(fit);
    terminal.open(host);
    term.current = terminal;

    const ws = new WebSocket(`ws://${location.host}/api/terminal?window=${encodeURIComponent(target.id)}`);
    ws.binaryType = "arraybuffer";
    socket.current = ws;
    const send = (data: string) => {
      if (ws.readyState === WebSocket.OPEN) ws.send(data);
    };
    const sendSize = () => send(resizeMessage(terminal.cols, terminal.rows));

    ws.onopen = () => {
      fit.fit();
      sendSize();
      terminal.focus();
    };
    ws.onmessage = (event) => terminal.write(new Uint8Array(event.data as ArrayBuffer));
    ws.onclose = () => setEnded(true);
    terminal.onData(send);
    terminal.onResize(sendSize);
    const observer = new ResizeObserver(() => fit.fit());
    observer.observe(host);

    return () => {
      observer.disconnect();
      ws.close();
      terminal.dispose();
    };
  }, [target.id]);

  const press = (bytes: string) => {
    const ws = socket.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(bytes);
    term.current?.focus();
  };

  return (
    <aside className="terminal-panel">
      <div className="terminal-head">
        <span className="terminal-dot" data-state={dotOf(state, ended)} aria-hidden="true" />
        <b className="terminal-title">{title}</b>
        <span className="terminal-sub">
          {target.name} · {target.path}
        </span>
        <span className="spacer" />
        <button className="close-button" onClick={onClose} aria-label={t(lang, "closeTerminal")}>
          ✕
        </button>
      </div>
      <div className="terminal-body" ref={container} />
      {ended && <div className="terminal-ended">{t(lang, "terminalEnded")}</div>}
      <div className="terminal-keys" role="group" aria-label={t(lang, "terminalKeys")}>
        {KEYS.map((key) => (
          <button key={key.label} onClick={() => press(key.bytes)}>
            {key.label}
          </button>
        ))}
      </div>
    </aside>
  );
}
