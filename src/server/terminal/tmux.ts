import type { OpenWindow, TerminalHost, TerminalViewer, TerminalWindow, ViewerEvents } from "../../terminal/host";

export interface TmuxOptions {
  session?: string;
  /** So tests and previews never touch the human's tmux server. */
  socket?: string;
}

const PANE_FORMAT = "#{window_id}\t#{window_name}\t#{pane_active}\t#{pane_current_command}\t#{pane_current_path}\t#{pane_id}\t#{socket_path}";

/**
 * One line per pane, and once per session for a window grouped sessions share. A window shows its
 * active pane's command and directory, as tmux's own window list does.
 */
function parseWindows(output: string): TerminalWindow[] {
  const windows = new Map<string, TerminalWindow & { tmux: { socket: string; panes: string[] } }>();
  for (const line of output.split("\n").filter(Boolean)) {
    const [id = "", name = "", active = "", command = "", path = "", pane = "", socket = ""] = line.split("\t");
    const window = windows.get(id) ?? { id, name, command, path, tmux: { socket, panes: [] } };
    if (!window.tmux.panes.includes(pane)) window.tmux.panes.push(pane);
    if (active === "1") Object.assign(window, { command, path });
    windows.set(id, window);
  }
  return [...windows.values()];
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
    const listed = await run(["list-panes", "-s", "-t", exact, "-F", PANE_FORMAT]);
    return listed.ok ? parseWindows(listed.out) : [];
  };

  // Viewer sessions share aldea's windows; the server-wide window id drops those duplicates.
  const elsewhere = async () => {
    const [all, own] = await Promise.all([run(["list-panes", "-a", "-F", PANE_FORMAT]), windows()]);
    if (!all.ok) return [];
    const owned = new Set(own.map((w) => w.id));
    return parseWindows(all.out).filter((w) => !owned.has(w.id));
  };

  async function create({ name, cwd, command, reuse }: OpenWindow): Promise<TerminalWindow> {
    if (reuse) {
      const open = (await windows()).find((w) => w.name === name);
      if (open) return open;
    }
    const exists = (await run(["has-session", "-t", exact])).ok;
    const program = command === undefined ? [] : [command];
    const created = exists
      ? await run(["new-window", "-t", `${exact}:`, "-n", name, "-c", cwd, "-P", "-F", PANE_FORMAT, ...program])
      : await run(["new-session", "-d", "-s", session, "-n", name, "-c", cwd, "-P", "-F", PANE_FORMAT, ...program]);
    const [window] = parseWindows(created.out);
    if (!created.ok || !window) throw new Error("tmux could not open the window");
    return window;
  }

  let opening: Promise<unknown> = Promise.resolve();

  return {
    available: async () => Bun.which("tmux") !== null,
    windows,
    elsewhere,

    open(window: OpenWindow) {
      // Looking up a name and creating it must not interleave, or two presses make two windows.
      const next = opening.then(() => create(window));
      opening = next.catch(() => {});
      return next;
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
      // Copy-mode, not tmux's `mouse` option, which would steal xterm's drag-selection. It is pane-wide,
      // so other clients on this window see the scroll. Serialized to keep wheel order.
      const target = `=${viewer}:${windowId}`;
      let scrolling: Promise<unknown> = Promise.resolve();
      return {
        write: (input) => proc.terminal?.write(input),
        resize: (cols, rows) => proc.terminal?.resize(cols, rows),
        scroll(lines) {
          const count = String(Math.abs(Math.trunc(lines)));
          if (count === "0") return;
          // `-e` leaves copy-mode on reaching the live bottom, so typing then reaches the program again.
          const up = ["copy-mode", "-e", "-t", target, ";", "send-keys", "-X", "-t", target, "-N", count, "scroll-up"];
          const down = ["if-shell", "-F", "-t", target, "#{pane_in_mode}", `send-keys -X -t ${target} -N ${count} scroll-down`];
          scrolling = scrolling.then(() => run(lines < 0 ? up : down));
        },
        close: () => proc.kill(),
      };
    },
  };
}
