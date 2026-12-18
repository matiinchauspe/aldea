export interface TerminalWindow {
  /** Stable for the window's life; an index would renumber when a neighbour closes. */
  id: string;
  name: string;
  command: string;
  /** The window's current directory, which ties it to a Tenaza session that reports no pane. */
  path: string;
  tmux?: { socket: string; panes: string[] };
}

export interface TerminalViewer {
  write(input: string | Uint8Array): void;
  resize(cols: number, rows: number): void;
  /**
   * Negative lines scroll toward older output; reaching the bottom returns to the live pane. It moves
   * what every client of that window shows; input and `close` return it live.
   */
  scroll(lines: number): void;
  close(): void;
}

export interface ViewerEvents {
  onData(bytes: Uint8Array): void;
  /** The viewer's terminal ended, whether the program exited or `close` was called. */
  onExit(): void;
}

export interface OpenWindow {
  name: string;
  cwd: string;
  /** Absent runs the host's default shell. */
  command?: string;
  /** A window already open under this name is returned as it is, so what runs in it survives. */
  reuse?: boolean;
}

/** tmux is the only adapter in v1; Orca plugs in here later. */
export interface TerminalHost {
  /** Absent means the host cannot tell, and is taken as there. */
  available?(): Promise<boolean>;
  windows(): Promise<TerminalWindow[]>;
  /** Windows the host runs outside aldea's own session, so a miss can say "not here" rather than "nowhere". */
  elsewhere(): Promise<TerminalWindow[]>;
  open(window: OpenWindow): Promise<TerminalWindow>;
  /** Rejects when the window is gone. A viewer never changes what another client of the host shows, but for `scroll`. */
  attach(windowId: string, events: ViewerEvents): Promise<TerminalViewer>;
}
