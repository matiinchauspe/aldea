import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { useEffect, useRef, useState } from "react";
import { t, type Lang } from "../../i18n";
import type { TerminalWindow } from "../../terminal/host";
import { KEYS } from "../../terminal/keys";
import { resizeMessage, scrollMessage } from "../../terminal/protocol";
import { wheelLines } from "./wheel";

interface Props {
  window: TerminalWindow;
  lang: Lang;
  /** While the rail is dragged the panel holds its size, since each refit resizes the tmux window behind it. */
  resizing: boolean;
}

export function TerminalPanel({ window: target, lang, resizing }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const socket = useRef<WebSocket | undefined>(undefined);
  const term = useRef<Terminal | undefined>(undefined);
  const [ended, setEnded] = useState(false);
  const refit = useRef<(() => void) | undefined>(undefined);
  const held = useRef(resizing);
  held.current = resizing;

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

    // tmux uses the alternate screen, so xterm has no history and would send ↑/↓ to the program. Wheel
    // goes to tmux instead, once per frame since each message runs a tmux command.
    let pending = 0;
    let frame = 0;
    terminal.attachCustomWheelEventHandler((wheel) => {
      if (wheel.ctrlKey) return true;
      wheel.preventDefault();
      const cell = (terminal.element?.clientHeight ?? 0) / terminal.rows || 1;
      pending += wheelLines(wheel, cell, terminal.rows);
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        const lines = Math.trunc(pending);
        pending -= lines;
        if (lines) send(scrollMessage(lines));
      });
      return false;
    });
    terminal.onResize(sendSize);
    refit.current = () => fit.fit();
    const observer = new ResizeObserver(() => {
      if (!held.current) fit.fit();
    });
    observer.observe(host);

    return () => {
      refit.current = undefined;
      observer.disconnect();
      cancelAnimationFrame(frame);
      ws.close();
      terminal.dispose();
    };
  }, [target.id]);

  useEffect(() => {
    if (!resizing) refit.current?.();
  }, [resizing]);

  const press = (bytes: string) => {
    const ws = socket.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(bytes);
    term.current?.focus();
  };

  return (
    <div className="terminal-view">
      <div className="terminal-sub" title={target.path}>
        {target.name} · {target.path}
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
    </div>
  );
}
