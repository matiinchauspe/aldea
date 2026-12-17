import type { OpenWindow, TerminalHost, TerminalViewer, TerminalWindow, ViewerEvents } from "../../terminal/host";

export interface TmuxOptions {
  session?: string;
  /** So tests and previews never touch the human's tmux server. */
  socket?: string;
}

const WINDOW_FORMAT = "#{window_id}\t#{window_name}\t#{pane_current_command}\t#{pane_current_path}";

function parseWindows(output: string): TerminalWindow[] {
  return output
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [id = "", name = "", command = "", path = ""] = line.split("\t");
      return { id, name, command, path };
    });
}

export function createTmuxHost({ session = "aldea", socket }: TmuxOptions = {}): TerminalHost {
  // `=` makes the match exact: tmux otherwise falls back to a name prefix and could pick a viewer's `aldea-web-*`.
  const exact = `=${session}`;
  const base = ["tmux", ...(socket ? ["-L", socket] : [])];
  // tmux refuses to start a client inside another tmux while $TMUX is set, and aldea may be launched from one.
  const env = { ...process.env, TERM: "xterm-256color", TMUX: undefined };
  let viewers = 0;

  async function run(args: string[]): Promise<{ ok: boolean; out: string }> {
    const proc = Bun.spawn([...base, ...args], { stdout: "pipe", stderr: "pipe", env });
    const [out, , code] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited]);
    return { ok: code === 0, out: out.trim() };
  }

  const windows = async () => {
    const listed = await run(["list-windows", "-t", `${exact}:`, "-F", WINDOW_FORMAT]);
    return listed.ok ? parseWindows(listed.out) : [];
  };

  // Viewer sessions share aldea's windows; the server-wide window id drops those duplicates.
  const elsewhere = async () => {
    const [all, own] = await Promise.all([run(["list-windows", "-a", "-F", WINDOW_FORMAT]), windows()]);
    if (!all.ok) return [];
    const owned = new Set(own.map((w) => w.id));
    return parseWindows(all.out).filter((w) => !owned.has(w.id));
  };

  return {
    available: async () => Bun.which("tmux") !== null,
    windows,
    elsewhere,

    async open({ name, cwd, command }: OpenWindow) {
      const exists = (await run(["has-session", "-t", exact])).ok;
      const created = exists
        ? await run(["new-window", "-t", `${exact}:`, "-n", name, "-c", cwd, "-P", "-F", WINDOW_FORMAT, command])
        : await run(["new-session", "-d", "-s", session, "-n", name, "-c", cwd, "-P", "-F", WINDOW_FORMAT, command]);
      const [window] = parseWindows(created.out);
      if (!created.ok || !window) throw new Error("tmux could not open the window");
      return window;
    },

    async attach(windowId: string, events: ViewerEvents): Promise<TerminalViewer> {
      if (!(await windows()).some((w) => w.id === windowId)) throw new Error(`no window ${windowId}`);
      // A grouped session shares the windows of `aldea` but keeps its own current window, so selecting
      // here never moves the window another terminal is showing; destroy-unattached reaps it on detach.
      const viewer = `${session}-web-${process.pid}-${++viewers}`;
      const proc = Bun.spawn(
        [
          ...base,
          "new-session", "-t", exact, "-s", viewer, ";",
          "set-option", "-t", viewer, "destroy-unattached", "on", ";",
          "select-window", "-t", `${viewer}:${windowId}`,
        ],
        { env, terminal: { cols: 120, rows: 30, data: (_terminal, bytes) => events.onData(bytes) } },
      );
      void proc.exited.then(events.onExit);
      return {
        write: (input) => proc.terminal?.write(input),
        resize: (cols, rows) => proc.terminal?.resize(cols, rows),
        close: () => proc.kill(),
      };
    },
  };
}
