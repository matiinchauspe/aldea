import { afterAll, describe, expect, setDefaultTimeout, spyOn, test } from "bun:test";
import { realpathSync } from "node:fs";
import { KEYS } from "../../terminal/keys";
import type { TerminalHost, TerminalViewer, TerminalWindow } from "../../terminal/host";
import { createTmuxHost } from "./tmux";

// Its own tmux server: the human's default server and sessions are never touched.
const socket = `aldea-test-${process.pid}`;
const host = createTmuxHost({ session: "aldea", socket });
const tmux = (...args: string[]) => Bun.spawnSync(["tmux", "-L", socket, ...args]).stdout.toString().trim();

setDefaultTimeout(20_000);

const closers: (() => void)[] = [];
afterAll(() => {
  for (const close of closers) close();
  tmux("kill-server");
});

async function until(check: () => boolean, what: string) {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await Bun.sleep(50);
  }
  throw new Error(`timed out waiting for ${what}`);
}

/**
 * A new pane reads as the tmux server's directory until its process enters `-c`, and a tmux built with
 * systemd (Ubuntu's) first waits up to a second for systemd to give the pane its own cgroup.
 */
async function listedAs(opened: TerminalWindow[]) {
  let listed = await host.windows();
  const settled = () => opened.every((w) => listed.find((l) => l.id === w.id)?.path === w.path);
  for (let i = 0; i < 40 && !settled(); i++) {
    await Bun.sleep(50);
    listed = await host.windows();
  }
  return listed;
}

async function watch(target: TerminalHost, windowId: string) {
  let output = "";
  const viewer: TerminalViewer = await target.attach(windowId, {
    onData: (bytes) => (output += new TextDecoder().decode(bytes)),
    onExit: () => {},
  });
  closers.push(viewer.close);
  return { viewer, seen: () => output };
}

/** Raw mode and no echo: the program shows exactly the bytes that reached it, control bytes as ^X. */
const ECHO_BYTES = `sh -c 'stty raw -echo; echo ready; cat -vt'`;

describe("tmux adapter", () => {
  test("opens a window running a command and streams its output", async () => {
    const window = await host.open({ name: "hello", cwd: "/tmp", command: `sh -c 'echo hello-from-window; sleep 30'` });
    expect(await host.windows()).toContainEqual(expect.objectContaining({ id: window.id, name: "hello" }));
    const { seen } = await watch(host, window.id);
    await until(() => seen().includes("hello-from-window"), "the window's output");
  });

  test("windows of another session are elsewhere, and aldea's own are not", async () => {
    const own = await host.open({ name: "own", cwd: "/tmp", command: "sleep 30" });
    tmux("new-session", "-d", "-s", "other", "-n", "away", "-c", "/tmp", "sleep 30");
    const away = (await host.elsewhere()).map((w) => w.name);
    expect(away).toContain("away");
    expect((await host.elsewhere()).map((w) => w.id)).not.toContain(own.id);
  });

  test("a window names every pane in it and the server they are on, so a session's pane finds it", async () => {
    const window = await host.open({ name: "split", cwd: "/tmp", command: "sleep 30" });
    const added = tmux("split-window", "-d", "-t", window.id, "-c", "/", "-P", "-F", "#{pane_id}", "sleep 30");
    const listed = (await listedAs([window])).find((w) => w.id === window.id);
    expect(listed?.tmux?.socket).toBe(tmux("display-message", "-p", "#{socket_path}"));
    expect(listed?.tmux?.panes).toEqual([...window.tmux!.panes, added]);
    expect(listed?.path).toBe(window.path);
    tmux("new-session", "-d", "-s", "panes-away", "-n", "far", "sleep 30");
    tmux("new-session", "-d", "-t", "=panes-away", "-s", "panes-away-viewer");
    const far = (await host.elsewhere()).find((w) => w.name === "far");
    expect(far?.tmux?.panes).toHaveLength(1);
  });

  test("a new window reports the directory it was opened in, as the window list shows it later", async () => {
    // One open can win the race `open` guards against, so the test opens enough that losing it shows.
    const opened = [];
    for (let i = 0; i < 20; i++) opened.push(await host.open({ name: `dir-${i}`, cwd: "/tmp", command: "sleep 30" }));
    const listed = await listedAs(opened);
    for (const window of opened) {
      expect(window.path).toBe(realpathSync("/tmp"));
      expect(listed.find((w) => w.id === window.id)?.path).toBe(window.path);
    }
  });

  test("a reused window opens once: the second open finds it by name and leaves what runs there alone", async () => {
    const first = await host.open({ name: "sh:keep", cwd: "/tmp", reuse: true });
    const pid = () => tmux("display-message", "-p", "-t", first.id, "#{pane_pid}");
    const before = pid();
    const second = await host.open({ name: "sh:keep", cwd: "/", reuse: true });
    expect(second.id).toBe(first.id);
    expect(pid()).toBe(before);
    expect((await host.windows()).filter((w) => w.name === "sh:keep")).toHaveLength(1);
  });

  test("two reused opens at once still make one window", async () => {
    const [a, b] = await Promise.all([1, 2].map(() => host.open({ name: "sh:twice", cwd: "/tmp", reuse: true })));
    expect(a!.id).toBe(b!.id);
    expect((await host.windows()).filter((w) => w.name === "sh:twice")).toHaveLength(1);
  });

  test("a window opened without a command runs the default shell in its directory", async () => {
    const window = await host.open({ name: "sh:plain", cwd: "/tmp", reuse: true });
    const { viewer, seen } = await watch(host, window.id);
    viewer.write("echo at-$(pwd -P)\r");
    await until(() => seen().includes(`at-${realpathSync("/tmp")}`), "the shell to answer from its directory");
  });

  test("an unknown window is refused", async () => {
    await expect(host.attach("@9999", { onData: () => {}, onExit: () => {} })).rejects.toThrow("no window");
  });

  test("every key button reaches the program as the bytes a terminal sends", async () => {
    const window = await host.open({ name: "keys", cwd: "/tmp", command: ECHO_BYTES });
    const { viewer, seen } = await watch(host, window.id);
    await until(() => seen().includes("ready"), "the program to start");
    const shown: Record<string, string> = {
      Esc: "^[",
      "↑": "^[[A",
      "↓": "^[[B",
      Enter: "^M",
      Tab: "^I",
      "Shift-Tab": "^[[Z",
      Ctrl: "^C",
    };
    for (const key of KEYS) {
      const before = seen().length;
      viewer.write(key.bytes);
      const expected = shown[key.label] ?? (key.label === "Ctrl-C" ? shown.Ctrl! : key.label);
      await until(() => seen().slice(before).includes(expected), `${key.label} to reach the program`);
    }
  });

  test("scrolling walks the pane's history without touching any option, and the live bottom takes typing again", async () => {
    const window = await host.open({ name: "history", cwd: "/tmp", command: `sh -c 'seq 1 500; stty raw -echo; echo ready; cat -vt'` });
    const { viewer, seen } = await watch(host, window.id);
    await until(() => seen().includes("ready"), "the program to start");
    const options = () => [tmux("show-options", "-g"), tmux("show-options", "-t", "=aldea"), tmux("show-window-options", "-g")].join("\n");
    const before = options();
    const pane = () => tmux("display-message", "-p", "-t", window.id, "#{pane_in_mode} #{scroll_position}").split(" ").map(Number);

    expect(pane()[0]).toBe(0);
    viewer.scroll(-20);
    await until(() => pane()[0] === 1 && pane()[1]! >= 20, "the pane to scroll back into its history");
    viewer.scroll(5);
    await until(() => pane()[1]! > 0 && pane()[1]! < 20, "a scroll back down to come closer to the bottom");
    viewer.scroll(1000);
    await until(() => pane()[0] === 0, "the live pane to return at the bottom");

    const mark = seen().length;
    viewer.write("typed");
    await until(() => seen().slice(mark).includes("typed"), "typing to reach the program");
    expect(options()).toBe(before);
  });

  for (const keys of ["emacs", "vi"]) {
    test(`with ${keys} mode-keys, typing while scrolled up leaves history and reaches the program whole and in order`, async () => {
      const window = await host.open({ name: `typed-${keys}`, cwd: "/tmp", command: `sh -c 'seq 1 500; stty raw -echo; echo ready; cat -vt'` });
      tmux("set-window-option", "-t", window.id, "mode-keys", keys);
      const { viewer, seen } = await watch(host, window.id);
      await until(() => seen().includes("ready"), "the program to start");
      const inMode = () => tmux("display-message", "-p", "-t", window.id, "#{pane_in_mode}") === "1";

      viewer.scroll(-20);
      await until(inMode, "the pane to scroll into its history");
      const mark = seen().length;
      for (const bytes of ["jk", "q/", "\x1b", "\r", "\x03", "end"]) viewer.write(bytes);
      await until(() => seen().slice(mark).includes("jkq/^[^M^Cend"), "every byte to reach the program, in order");
      expect(inMode()).toBe(false);
    });
  }

  test("typing still reaches the program when the copy-mode check cannot run", async () => {
    const window = await host.open({ name: "check-fails", cwd: "/tmp", command: ECHO_BYTES });
    const { viewer, seen } = await watch(host, window.id);
    await until(() => seen().includes("ready"), "the program to start");
    const mark = seen().length;
    const spawn = spyOn(Bun, "spawn").mockImplementation(() => {
      throw new Error("spawn failed");
    });
    try {
      viewer.write("kept");
      await until(() => seen().slice(mark).includes("kept"), "the bytes to reach the program");
    } finally {
      spawn.mockRestore();
    }
  });

  test("a burst of wheel steps scrolls by their sum, however few tmux calls carry it", async () => {
    const window = await host.open({ name: "burst", cwd: "/tmp", command: `sh -c 'seq 1 500; sleep 60'` });
    const { viewer, seen } = await watch(host, window.id);
    await until(() => seen().includes("500"), "the history to print");
    for (let i = 0; i < 30; i++) viewer.scroll(-1);
    for (let i = 0; i < 10; i++) viewer.scroll(1);
    const position = () => tmux("display-message", "-p", "-t", window.id, "#{scroll_position}");
    await until(() => position() === "20", "the pane to rest 20 lines up");
    await Bun.sleep(300);
    expect(position()).toBe("20");
  });

  test("a write right behind a scroll lands after it, so the view ends at the live bottom", async () => {
    const window = await host.open({ name: "behind", cwd: "/tmp", command: `sh -c 'seq 1 500; stty raw -echo; echo ready; cat -vt'` });
    const { viewer, seen } = await watch(host, window.id);
    await until(() => seen().includes("ready"), "the program to start");
    const mark = seen().length;
    viewer.scroll(-20);
    viewer.write("after");
    await until(() => seen().slice(mark).includes("after"), "the write to reach the program");
    await Bun.sleep(300);
    expect(tmux("display-message", "-p", "-t", window.id, "#{pane_in_mode}")).toBe("0");
  });

  test("closing a viewer scrolled up leaves the pane live for the next one", async () => {
    const window = await host.open({ name: "closed-up", cwd: "/tmp", command: `sh -c 'seq 1 500; stty raw -echo; echo ready; cat -vt'` });
    const inMode = () => tmux("display-message", "-p", "-t", window.id, "#{pane_in_mode}");
    const first = await watch(host, window.id);
    await until(() => first.seen().includes("ready"), "the program to start");
    first.viewer.scroll(-20);
    await until(() => inMode() === "1", "the pane to scroll into its history");
    first.viewer.close();
    await until(() => inMode() === "0", "the pane to leave its history");

    const second = await watch(host, window.id);
    second.viewer.scroll(-20);
    second.viewer.close();
    await Bun.sleep(500);
    expect(inMode()).toBe("0");
  });

  test("scrolling down on a live pane does not enter history", async () => {
    const window = await host.open({ name: "live", cwd: "/tmp", command: "sleep 60" });
    const { viewer } = await watch(host, window.id);
    viewer.scroll(10);
    await Bun.sleep(300);
    expect(tmux("display-message", "-p", "-t", window.id, "#{pane_in_mode}")).toBe("0");
  });

  test("Ctrl-C interrupts the program", async () => {
    const window = await host.open({
      name: "interrupt",
      cwd: "/tmp",
      command: `sh -c 'trap "echo interrupted; sleep 30" INT; echo ready; while :; do sleep 0.05; done'`,
    });
    const { viewer, seen } = await watch(host, window.id);
    await until(() => seen().includes("ready"), "the program to start");
    viewer.write("\x03");
    await until(() => seen().includes("interrupted"), "the interrupt");
  });

  test("resizing the viewer resizes the window in both columns and rows", async () => {
    const window = await host.open({ name: "size", cwd: "/tmp", command: "sleep 60" });
    const { viewer } = await watch(host, window.id);
    // The status line takes a row of the client, so the window is `rows` or `rows - 1` tall.
    const fits = (cols: number, rows: number) => {
      const [width, height] = tmux("display-message", "-p", "-t", window.id, "#{window_width} #{window_height}").split(" ").map(Number);
      return width === cols && (height === rows || height === rows - 1);
    };
    viewer.resize(100, 30);
    await until(() => fits(100, 30), "100 columns by 30 rows");
    viewer.resize(60, 12);
    await until(() => fits(60, 12), "60 columns by 12 rows");
  });

  test("a viewer never moves the window another client shows, and leaves nothing behind", async () => {
    const first = await host.open({ name: "first", cwd: "/tmp", command: "sleep 60" });
    const second = await host.open({ name: "second", cwd: "/tmp", command: "sleep 60" });
    tmux("select-window", "-t", `aldea:${first.id}`);
    const terminal = Bun.spawn(["tmux", "-L", socket, "attach", "-t", "=aldea"], {
      // CI runners leave TERM unset, and tmux refuses to attach without it.
      env: { ...process.env, TERM: "xterm-256color", TMUX: undefined },
      terminal: { cols: 80, rows: 24, data: () => {} },
    });
    closers.push(() => terminal.kill());
    const shown = () => tmux("display-message", "-p", "-t", "=aldea:", "#{window_id}");
    await until(() => tmux("list-clients", "-t", "=aldea").length > 0, "the human's client");
    expect(shown()).toBe(first.id);

    const viewerSessions = () => tmux("list-sessions", "-F", "#{session_name}").split("\n").filter((n) => n.startsWith("aldea-web-")).length;
    const before = viewerSessions();
    const { viewer } = await watch(host, second.id);
    await until(() => viewerSessions() === before + 1, "the viewer's session");
    expect(shown()).toBe(first.id);

    viewer.close();
    await until(() => viewerSessions() === before, "the viewer's session to go");
    expect(shown()).toBe(first.id);
  });
});
