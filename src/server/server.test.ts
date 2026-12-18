import { afterEach, describe, expect, test } from "bun:test";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import type { Board } from "../model/board";
import { board } from "../model/fixtures";
import type { ShellDir } from "../model/shell";
import { startServer, type ServerOptions, type VillageMessage } from "./server";
import { fileCommitCount } from "./github";
import { frameData, takeFrames } from "./tenaza";
import type { OpenWindow, TerminalHost, TerminalViewer, ViewerEvents } from "../terminal/host";
import { resizeMessage, scrollMessage } from "../terminal/protocol";

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

function fakeTenaza(frame: Board = board, ...more: Board[]) {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/events") return new Response("no", { status: 404 });
      const body = new ReadableStream({
        start(controller) {
          for (const f of [frame, ...more]) controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ v: 1, ...f })}\n\n`));
        },
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    },
  });
  cleanup.push(() => void server.stop(true));
  return `http://127.0.0.1:${server.port}`;
}

function aldea(tenazaUrl: string, world?: ServerOptions["world"], terminals?: TerminalHost) {
  const running = startServer({ port: 0, tenazaUrl, page: new Response("page"), retryMs: 20, world, terminals });
  cleanup.push(running.stop);
  return running.server;
}

async function nextMessage(response: Response): Promise<VillageMessage> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) throw new Error("stream ended before a message");
    buffer += decoder.decode(value, { stream: true });
    const { frames } = takeFrames(buffer);
    const data = frames.map(frameData).find((d) => d !== undefined);
    if (data !== undefined) {
      void reader.cancel();
      return JSON.parse(data) as VillageMessage;
    }
  }
}

describe("server", () => {
  test("binds to loopback only", () => {
    const server = aldea(fakeTenaza());
    expect(server.hostname).toBe("127.0.0.1");
  });

  test("streams the village built from Tenaza's board", async () => {
    const server = aldea(fakeTenaza());
    const message = await nextMessage(await fetch(`http://127.0.0.1:${server.port}/api/village`));
    expect(message.status).toBe("up");
    if (message.status !== "up") return;
    expect(message.village.workshops.map((w) => w.name)).toEqual(["tenaza", "yunque"]);
    expect(message.village.apprentices).toHaveLength(5);
  });

  test("a reload keeps every apprentice's trade: the server holds it, not the page", async () => {
    const at = (s: number) => new Date(Date.parse("2026-12-14T10:00:00Z") + s * 1000).toISOString();
    const call = (s: number, name: string): Board => ({ sessions: [{ id: "a", project: "p", lastTool: { name, ts: at(s) } }] });
    const frames = [...Array.from({ length: 20 }, (_, i) => call(i * 3, "Read")), call(60, "Edit")];
    const server = aldea(fakeTenaza(...frames));
    let message = await village(server);
    while (message.status !== "up" || message.village.apprentices[0]?.activity !== "edit") message = await village(server);
    for (const reload of [message, await village(server)]) {
      if (reload.status !== "up") throw new Error("down");
      expect(reload.village.apprentices[0]).toMatchObject({ activity: "edit", trade: "read" });
    }
  });

  test("says Tenaza is down instead of an empty village when the daemon is unreachable", async () => {
    const server = aldea("http://127.0.0.1:1");
    const message = await nextMessage(await fetch(`http://127.0.0.1:${server.port}/api/village`));
    expect(message).toEqual({ status: "down" });
  });

  test("refuses a foreign Origin and accepts its own", async () => {
    const server = aldea(fakeTenaza());
    const url = `http://127.0.0.1:${server.port}/api/village`;
    const foreign = await fetch(url, { headers: { origin: "http://evil.example" } });
    expect(foreign.status).toBe(403);
    const own = await fetch(url, { headers: { origin: `http://127.0.0.1:${server.port}` } });
    expect(own.status).toBe(200);
    void own.body?.cancel();
  });

  test("stopping the server ends the heartbeat of a village stream still open", async () => {
    const thrown: unknown[] = [];
    const record = (error: unknown) => thrown.push(error);
    process.on("uncaughtException", record);
    cleanup.push(() => void process.off("uncaughtException", record));
    const running = startServer({ port: 0, tenazaUrl: fakeTenaza(), page: new Response("page"), retryMs: 20, heartbeatMs: 5 });
    const open = await fetch(`http://127.0.0.1:${running.server.port}/api/village`);
    void open.body!.getReader().read();
    await Bun.sleep(20);
    running.stop();
    await Bun.sleep(50);
    expect(thrown).toEqual([]);
  });
});

function tempHome() {
  const home = mkdtempSync(join(tmpdir(), "aldea-test-"));
  cleanup.push(() => rmSync(home, { recursive: true, force: true }));
  return home;
}

async function village(server: { port?: number }): Promise<VillageMessage> {
  return nextMessage(await fetch(`http://127.0.0.1:${server.port}/api/village`));
}

describe("the workshop sheet", () => {
  test("lays the village out from talleres.toml and counts commits into tiers", async () => {
    const home = tempHome();
    writeFileSync(
      join(home, "talleres.toml"),
      '[yunque]\nbarrio = "herreria"\nrepo = "me/yunque"\ncolor = "#3a7bd5"\n',
    );
    const server = aldea(fakeTenaza(), { home, commitCount: async () => 1500, pollMs: 20 });
    const deadline = Date.now() + 3000;
    let yunque;
    while (Date.now() < deadline) {
      const message = await village(server);
      if (message.status === "up") yunque = message.village.workshops.find((w) => w.project === "yunque");
      if (yunque?.tier === "hall") break;
      await Bun.sleep(30);
    }
    expect(yunque).toMatchObject({ inForge: true, tier: "hall", color: "#3a7bd5" });
  });

  test("a workshop grows a tier when its commit count crosses the next step", async () => {
    const home = tempHome();
    writeFileSync(join(home, "talleres.toml"), '[yunque]\nbarrio = "herreria"\nrepo = "me/yunque"\n');
    const counts = join(home, "commits.json");
    writeFileSync(counts, JSON.stringify({ "me/yunque": 50 }));
    const server = aldea(fakeTenaza(), { home, commitCount: fileCommitCount(counts), commitTtlMs: 0, pollMs: 20 });
    const tierOnce = async (want: string) => {
      const deadline = Date.now() + 3000;
      let tier;
      while (Date.now() < deadline) {
        const message = await village(server);
        if (message.status === "up") tier = message.village.workshops.find((w) => w.project === "yunque")?.tier;
        if (tier === want) break;
        await Bun.sleep(30);
      }
      return tier;
    };
    expect(await tierOnce("cabin")).toBe("cabin");
    writeFileSync(counts, JSON.stringify({ "me/yunque": 1500 }));
    expect(await tierOnce("hall")).toBe("hall");
  });

  describe("the commit counter reads the repo the workshop resolves", () => {
    const git = (dir: string, ...args: string[]) =>
      Bun.spawnSync(["git", "-C", dir, "-c", "user.email=t@t", "-c", "user.name=t", ...args]);

    function checkout(origin: string) {
      const dir = realpathSync(mkdtempSync(join(tmpdir(), "aldea-git-")));
      cleanup.push(() => rmSync(dir, { recursive: true, force: true }));
      git(dir, "init", "-q");
      git(dir, "remote", "add", "origin", origin);
      git(dir, "commit", "--allow-empty", "-q", "-m", "init");
      return dir;
    }

    async function run(dir: string, sheet: string, workspace?: string) {
      const home = tempHome();
      writeFileSync(join(home, "talleres.toml"), sheet);
      const asked: string[] = [];
      const running = startServer({
        port: 0,
        tenazaUrl: fakeTenaza({ sessions: [{ id: "s", project: dir, lastEventTs: "2026-12-14T10:00:00.000Z" }] }),
        page: new Response("page"),
        retryMs: 20,
        world: { home, pollMs: 20, commitCount: async (repo) => (asked.push(repo), 1500) },
        workshop: { workspace },
      });
      cleanup.push(running.stop);
      const deadline = Date.now() + 1500;
      let tier: string | undefined;
      while (Date.now() < deadline && tier !== "hall") {
        const message = await village(running.server);
        if (message.status === "up") tier = message.village.workshops[0]?.tier;
        await Bun.sleep(30);
      }
      return { asked: [...new Set(asked)], tier };
    }

    test("a repo deduced from origin, with no sheet repo, grows the building", async () => {
      const dir = checkout("git@github.com:me/app.git");
      expect(await run(dir, "")).toEqual({ asked: ["me/app"], tier: "hall" });
    });

    test("the sheet's repo is the one counted when it is declared", async () => {
      const dir = checkout("git@github.com:me/app.git");
      expect(await run(dir, `[${dir.split("/").at(-1)}]\nrepo = "fork/app"\n`)).toEqual({ asked: ["fork/app"], tier: "hall" });
    });

    test("a worktree of the wrapper has no repo to count", async () => {
      const wrapper = checkout("git@github.com:me/wrapper.git");
      const worktree = join(realpathSync(mkdtempSync(join(tmpdir(), "aldea-orca-"))), "estudio-legal");
      cleanup.push(() => rmSync(join(worktree, ".."), { recursive: true, force: true }));
      git(wrapper, "worktree", "add", "-q", "-b", "estudio-legal", worktree);
      expect(await run(worktree, "", wrapper)).toEqual({ asked: [], tier: "cabin" });
    });
  });

  test("a malformed sheet is reported with its line, and the village still draws", async () => {
    const home = tempHome();
    writeFileSync(join(home, "talleres.toml"), '[yunque]\ncolor = "red"\n');
    const message = await village(aldea(fakeTenaza(), { home }));
    expect(message.status).toBe("up");
    if (message.status !== "up") return;
    expect(message.sheetError?.line).toBe(2);
    expect(message.village.workshops.map((w) => w.name)).toEqual(["tenaza", "yunque"]);
  });

  test("a missing sheet is no error", async () => {
    const message = await village(aldea(fakeTenaza(), { home: tempHome() }));
    expect(message.status === "up" && message.sheetError).toBeFalsy();
  });

  test("a reload keeps every plot, and a new project never moves an existing one", async () => {
    const home = tempHome();
    const first = await village(aldea(fakeTenaza(), { home }));
    if (first.status !== "up") throw new Error("down");
    const plots = JSON.parse(readFileSync(join(home, "plots.json"), "utf8"));
    expect(Object.keys(plots).sort()).toEqual(["tenaza", "yunque"]);

    const grown: Board = { sessions: [{ id: "n", project: "aaa-new" }, ...board.sessions] };
    const second = await village(aldea(fakeTenaza(grown), { home }));
    if (second.status !== "up") throw new Error("down");
    for (const w of first.village.workshops) {
      expect(second.village.workshops.find((x) => x.project === w.project)?.plot).toEqual(w.plot);
    }
  });

  test("a session in a plain folder with no repo goes to the Outskirts; a real repo root gets a workshop", async () => {
    const home = tempHome();
    const repo = join(home, "a-repo");
    mkdirSync(join(repo, ".git"), { recursive: true });
    const frame: Board = {
      sessions: [
        { id: "in", project: repo },
        { id: "out", project: join(home, "plain-folder") },
        { id: "none", project: "(sin proyecto)" },
      ],
    };
    const message = await village(aldea(fakeTenaza(frame)));
    if (message.status !== "up") throw new Error("down");
    const place = (id: string) => message.village.apprentices.find((a) => a.id === id)?.place;
    expect(place("in")).toBe("workshop");
    expect(place("out")).toBe("outskirts");
    expect(place("none")).toBe("outskirts");
    expect(message.village.workshops.map((w) => w.name)).toEqual(["a-repo"]);
  });
});

function fakeTerminals() {
  const received: (string | Uint8Array)[] = [];
  const resizes: [number, number][] = [];
  const scrolls: number[] = [];
  let events: ViewerEvents | undefined;
  const host: TerminalHost = {
    windows: async () => [{ id: "@1", name: "w", command: "sh", path: "/p" }],
    elsewhere: async () => [{ id: "@2", name: "other", command: "zsh", path: "/q" }],
    open: async () => ({ id: "@1", name: "w", command: "sh", path: "/p" }),
    attach: async (id, e) => {
      if (id !== "@1") throw new Error("no window");
      events = e;
      const viewer: TerminalViewer = {
        write: (input) => received.push(input),
        resize: (cols, rows) => resizes.push([cols, rows]),
        scroll: (lines) => scrolls.push(lines),
        close: () => {},
      };
      return viewer;
    },
  };
  return { host, received, resizes, scrolls, emit: (bytes: Uint8Array) => events?.onData(bytes) };
}

async function until(check: () => boolean) {
  for (let i = 0; i < 100 && !check(); i++) await Bun.sleep(20);
  expect(check()).toBe(true);
}

function connect(port: number, window: string, origin: string) {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/api/terminal?window=${window}`, { headers: { origin } } as never);
  socket.binaryType = "arraybuffer";
  cleanup.push(() => socket.close());
  return socket;
}

describe("terminal websocket", () => {
  test("refuses a foreign Origin before upgrading, on both terminal routes", async () => {
    const server = aldea(fakeTenaza(), undefined, fakeTerminals().host);
    for (const path of ["/api/terminal?window=@1", "/api/terminals", "/api/terminals/elsewhere"]) {
      const response = await fetch(`http://127.0.0.1:${server.port}${path}`, { headers: { origin: "http://evil.example" } });
      expect(response.status).toBe(403);
    }
  });

  test("carries keystrokes verbatim, output back, and resizes by their own message", async () => {
    const terminals = fakeTerminals();
    const server = aldea(fakeTenaza(), undefined, terminals.host);
    const socket = connect(server.port!, "@1", `http://127.0.0.1:${server.port}`);
    const output: Uint8Array[] = [];
    socket.onmessage = (event) => output.push(new Uint8Array(event.data as ArrayBuffer));
    await new Promise((resolve) => (socket.onopen = resolve));

    socket.send(resizeMessage(90, 20));
    socket.send(scrollMessage(-3));
    socket.send('\x03{"not":"json"}\x1b[A');
    terminals.emit(new Uint8Array([104, 105]));

    await until(() => terminals.received.length === 1 && output.length === 1 && terminals.scrolls.length === 1);
    expect(terminals.resizes).toEqual([[90, 20]]);
    expect(terminals.scrolls).toEqual([-3]);
    expect(terminals.received).toEqual(['\x03{"not":"json"}\x1b[A']);
    expect(Array.from(output[0]!)).toEqual([104, 105]);
  });

  test("closes the socket when the window is gone", async () => {
    const server = aldea(fakeTenaza(), undefined, fakeTerminals().host);
    const socket = connect(server.port!, "@404", `http://127.0.0.1:${server.port}`);
    const closed = new Promise<number>((resolve) => (socket.onclose = (event) => resolve(event.code)));
    expect(await closed).toBe(1011);
  });

  test("is not reachable through the machine's LAN address", async () => {
    const server = aldea(fakeTenaza(), undefined, fakeTerminals().host);
    const lan = Object.values(networkInterfaces())
      .flat()
      .find((address) => address?.family === "IPv4" && !address.internal);
    if (!lan) return;
    await expect(fetch(`http://${lan.address}:${server.port}/api/terminals`)).rejects.toThrow();
  });
});

describe("create apprentice", () => {
  function withHost(workspace: string | null = "/work/yunque") {
    const opened: OpenWindow[] = [];
    const host: TerminalHost = {
      ...fakeTerminals().host,
      open: async (window) => {
        opened.push(window);
        return { id: "@7", name: window.name, command: "claude", path: window.cwd };
      },
    };
    const running = startServer({
      port: 0,
      tenazaUrl: fakeTenaza(),
      page: new Response("page"),
      retryMs: 20,
      terminals: host,
      apprentice: { workspace: workspace ?? undefined, claude: "/stubs/claude" },
    });
    cleanup.push(running.stop);
    const base = `http://127.0.0.1:${running.server.port}`;
    const ready = async () => void (await nextMessage(await fetch(`${base}/api/village`)));
    const post = (body: unknown, headers: Record<string, string> = {}) =>
      fetch(`${base}/api/apprentice`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
    return { opened, ready, post, base };
  }

  test("opens one window at the workspace root running claude with a prompt that names the project and ticket", async () => {
    const { opened, ready, post } = withHost();
    await ready();
    const response = await post({ project: "yunque", ticket: "aldea-v1/10" });
    expect(response.status).toBe(200);
    expect(((await response.json()) as { window: { id: string } }).window.id).toBe("@7");
    expect(opened).toHaveLength(1);
    expect(opened[0]).toMatchObject({ name: "aldea-v1/10", cwd: "/work/yunque" });
    expect(opened[0]!.command).toStartWith("'/stubs/claude' 'Your first shell command must be exactly: tenaza label project=yunque ticket=aldea-v1/10.");
  });

  test("answers 403 to a foreign Origin, 405 to a PUT, 404 for an unknown workshop, 400 for an unsafe word", async () => {
    const { opened, ready, post, base } = withHost();
    await ready();
    expect((await post({ project: "yunque", ticket: "1" }, { origin: "http://evil.example" })).status).toBe(403);
    expect((await fetch(`${base}/api/apprentice`, { method: "PUT" })).status).toBe(405);
    expect((await post({ project: "nowhere", ticket: "1" })).status).toBe(404);
    expect((await post({ project: "yunque", ticket: "1; rm -rf ~" })).status).toBe(400);
    expect((await post({ project: "yunque", ticket: 7 })).status).toBe(400);
    expect(opened).toEqual([]);
  });

  test("refuses when ALDEA_WORKSPACE is not set, and has no route without a terminal host", async () => {
    const { opened, ready, post } = withHost(null);
    const bare = aldea(fakeTenaza());
    expect((await fetch(`http://127.0.0.1:${bare.port}/api/apprentice`, { method: "POST" })).status).toBe(404);
    await ready();
    const response = await post({ project: "yunque", ticket: "1" });
    expect(response.status).toBe(503);
    expect(opened).toEqual([]);
  });
});

describe("train agent", () => {
  function withTickets(sessions: Board["sessions"], workspace: string | null = "init", host?: Partial<TerminalHost>) {
    const root = tempHome();
    const feature = join(root, ".yun", "artifacts", "yunque", "v1");
    mkdirSync(feature, { recursive: true });
    for (const n of ["01", "02", "03"]) writeFileSync(join(feature, `${n}-t.md`), `# ${n} — T${n}\n\n**Status:** open\n`);
    const home = tempHome();
    writeFileSync(join(home, "talleres.toml"), '[yunque]\ntickets = "artifacts:yunque"\n');
    const opened: OpenWindow[] = [];
    const terminals: TerminalHost = {
      ...fakeTerminals().host,
      open: async (window) => {
        opened.push(window);
        return { id: `@${opened.length}`, name: window.name, command: "claude", path: window.cwd };
      },
      ...host,
    };
    const running = startServer({
      port: 0,
      tenazaUrl: fakeTenaza({ sessions }),
      page: new Response("page"),
      retryMs: 20,
      terminals,
      world: { home },
      workshop: { workspace: root },
      apprentice: { workspace: workspace === null ? undefined : root, claude: "/stubs/claude" },
    });
    cleanup.push(running.stop);
    const base = `http://127.0.0.1:${running.server.port}`;
    const ready = async () => void (await nextMessage(await fetch(`${base}/api/village`)));
    const train = async () => {
      const response = await fetch(`${base}/api/apprentice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: "yunque" }) });
      return { status: response.status, body: (await response.json()) as { ticket?: string; window?: { id: string }; error?: string } };
    };
    return { opened, ready, train, base, root };
  }

  test("takes the first open ticket no live agent holds, in the panel's order", async () => {
    const { opened, ready, train } = withTickets([{ id: "a", project: "yunque", ticket: "v1/01" }]);
    await ready();
    const { status, body } = await train();
    expect(status).toBe(200);
    expect(body.ticket).toBe("v1/02");
    expect(opened[0]!.command).toContain("tenaza label project=yunque ticket=v1/02.");
  });

  test("two trainings in a row take different tickets: a window still waiting holds its own", async () => {
    const { opened, ready, train } = withTickets([{ id: "a", project: "yunque", ticket: "v1/01" }]);
    await ready();
    const [first, second] = await Promise.all([train(), train()]);
    expect([first.body.ticket, second.body.ticket].sort()).toEqual(["v1/02", "v1/03"]);
    expect(opened).toHaveLength(2);
  });

  test("with every open ticket held, the agent starts free, labelled with its project alone", async () => {
    const held = ["v1/01", "v1/02", "v1/03"].map((ticket, i) => ({ id: `s${i}`, project: "yunque", ticket }));
    const { opened, ready, train } = withTickets(held);
    await ready();
    const { status, body } = await train();
    expect(status).toBe(200);
    expect(body.ticket).toBeUndefined();
    expect(opened[0]).toMatchObject({ name: "yunque" });
    expect(opened[0]!.command).toContain("tenaza label project=yunque. In the harness this is project yunque, whose artifacts are in .yun/artifacts/yunque/. Then wait for instructions");
    expect(opened[0]!.command).not.toContain("ticket=");
  });

  test("a project with no ticket source starts a free agent too", async () => {
    const { opened, ready, base } = withTickets([{ id: "a", project: "tenaza" }]);
    await ready();
    const response = await fetch(`${base}/api/apprentice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ project: "tenaza" }) });
    expect(response.status).toBe(200);
    expect(opened[0]!.command).toContain("tenaza label project=tenaza. In the harness this is project tenaza, whose artifacts are in .yun/artifacts/tenaza/. Then wait");
  });

  test("resumes a baton with an agent labelled by its project alone, and refuses a file .yun/handoffs does not list", async () => {
    const { opened, ready, base, root } = withTickets([]);
    mkdirSync(join(root, ".yun", "handoffs"), { recursive: true });
    writeFileSync(join(root, ".yun", "handoffs", "handoff-yunque-x.md"), "# Handoff\n");
    await ready();
    const post = (body: unknown) =>
      fetch(`${base}/api/apprentice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    expect((await post({ project: "yunque", baton: "../handoffs/handoff-yunque-x.md" })).status).toBe(404);
    expect((await post({ project: "yunque", baton: "handoff-yunque-x.md", ticket: "v1/01" })).status).toBe(400);
    expect((await post({ project: "yunque", baton: 7 })).status).toBe(400);
    expect(opened).toEqual([]);
    const response = await post({ project: "yunque", baton: "handoff-yunque-x.md" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ window: { id: "@1", name: "yunque", command: "claude", path: root } });
    expect(opened[0]!.command).toContain("tenaza label project=yunque. In the harness this is project yunque, whose artifacts are in .yun/artifacts/yunque/. Then read the baton .yun/handoffs/handoff-yunque-x.md");
    expect(opened[0]!.command).not.toContain("ticket=");
  });

  test("on a path-named workshop, Delegate, Train and Resume label with its path and name the folder its tickets are read from", async () => {
    const repo = join(tempHome(), "estudio");
    mkdirSync(join(repo, ".git"), { recursive: true });
    const { opened, ready, base, root } = withTickets([{ id: "a", project: repo }]);
    mkdirSync(join(root, ".yun", "artifacts", "estudio", "v2"), { recursive: true });
    for (const n of ["07", "08"]) writeFileSync(join(root, ".yun", "artifacts", "estudio", "v2", `${n}-t.md`), `# ${n} — T${n}\n\n**Status:** open\n`);
    mkdirSync(join(root, ".yun", "handoffs"), { recursive: true });
    writeFileSync(join(root, ".yun", "handoffs", "handoff-estudio-x.md"), "# Handoff\n");
    await ready();
    const message = await nextMessage(await fetch(`${base}/api/village`));
    expect(message.status === "up" && message.village.workshops.map((w) => w.project)).toContain(repo);
    const post = (body: unknown) =>
      fetch(`${base}/api/apprentice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

    expect((await post({ project: repo, ticket: "v2/07" })).status).toBe(200);
    expect(((await (await post({ project: repo })).json()) as { ticket?: string }).ticket).toBe("v2/08");
    expect((await post({ project: repo, baton: "handoff-estudio-x.md" })).status).toBe(200);

    const [delegate, train, resume] = opened.map((w) => w.command);
    expect(delegate).toContain(`tenaza label project=${repo} ticket=v2/07. In the harness this is project estudio, whose artifacts are in .yun/artifacts/estudio/. Then read ticket v2/07 of project estudio`);
    expect(train).toContain(`tenaza label project=${repo} ticket=v2/08. In the harness this is project estudio`);
    expect(resume).toContain(`tenaza label project=${repo}. In the harness this is project estudio, whose artifacts are in .yun/artifacts/estudio/. Then read the baton`);
  });

  test("an unlabelled session at the workspace root or in a worktree names the harness folder, not its own folder name", async () => {
    const root = realpathSync(tempHome());
    const worktree = join(root, ".worktrees", "estudio", "aw", "v2", "03-abc");
    const clone = join(root, "repos", "tool");
    for (const dir of [root, worktree, clone]) mkdirSync(join(dir, ".git"), { recursive: true });
    const home = tempHome();
    writeFileSync(join(home, "talleres.toml"), "");
    const opened: OpenWindow[] = [];
    const terminals: TerminalHost = {
      ...fakeTerminals().host,
      open: async (window) => (opened.push(window), { id: `@${opened.length}`, name: window.name, command: "claude", path: window.cwd }),
    };
    const running = startServer({
      port: 0,
      tenazaUrl: fakeTenaza({ sessions: [root, worktree, clone].map((project, i) => ({ id: `s${i}`, project })) }),
      page: new Response("page"),
      retryMs: 20,
      terminals,
      world: { home },
      workshop: { workspace: root },
      apprentice: { workspace: root, claude: "/stubs/claude" },
    });
    cleanup.push(running.stop);
    const base = `http://127.0.0.1:${running.server.port}`;
    await nextMessage(await fetch(`${base}/api/village`));
    const post = (body: unknown) =>
      fetch(`${base}/api/apprentice`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    for (const project of [root, worktree, clone]) {
      expect((await post({ project, ticket: "v2/03" })).status).toBe(200);
      expect((await post({ project })).status).toBe(200);
    }
    const commands = opened.map((w) => w.command);
    const named = (folder: string) => `In the harness this is project ${folder}, whose artifacts are in .yun/artifacts/${folder}/.`;
    expect(commands.slice(0, 2).every((c) => c?.includes(named("yunque")))).toBe(true);
    expect(commands.slice(2, 4).every((c) => c?.includes(named("estudio")))).toBe(true);
    expect(commands.slice(4, 6).every((c) => c?.includes(named("tool")))).toBe(true);
  });

  test("a GET says whether training can work, and why not", async () => {
    const ok = withTickets([]);
    expect(await (await fetch(`${ok.base}/api/apprentice`)).json()).toEqual({ ready: true });
    const noWorkspace = withTickets([], null);
    expect(await (await fetch(`${noWorkspace.base}/api/apprentice`)).json()).toEqual({ ready: false, reason: "workspace" });
    const noTmux = withTickets([], "init", { available: async () => false });
    expect(await (await fetch(`${noTmux.base}/api/apprentice`)).json()).toEqual({ ready: false, reason: "tmux" });
    const bare = aldea(fakeTenaza());
    expect(await (await fetch(`http://127.0.0.1:${bare.port}/api/apprentice`)).json()).toEqual({ ready: false, reason: "tmux" });
  });
});

describe("a workshop's shell", () => {
  function withShells(sessions: Board["sessions"], sheet = "") {
    const workspace = tempHome();
    mkdirSync(join(workspace, "repos", "tenaza"), { recursive: true });
    const home = tempHome();
    writeFileSync(join(home, "talleres.toml"), sheet);
    const opened: OpenWindow[] = [];
    const terminals: TerminalHost = {
      ...fakeTerminals().host,
      open: async (window) => {
        opened.push(window);
        return { id: "@9", name: window.name, command: "zsh", path: window.cwd };
      },
    };
    const running = startServer({
      port: 0,
      tenazaUrl: fakeTenaza({ sessions }),
      page: new Response("page"),
      retryMs: 20,
      terminals,
      world: { home },
      shell: { workspace },
    });
    cleanup.push(running.stop);
    const base = `http://127.0.0.1:${running.server.port}`;
    const ready = async () => void (await nextMessage(await fetch(`${base}/api/village`)));
    const where = async (project: string, headers: Record<string, string> = {}) => {
      const response = await fetch(`${base}/api/shell?project=${encodeURIComponent(project)}`, { headers });
      return { status: response.status, body: response.ok ? ((await response.json()) as ShellDir) : undefined };
    };
    const open = (project: string, headers: Record<string, string> = {}) =>
      fetch(`${base}/api/shell`, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify({ project }) });
    return { workspace, home, opened, ready, where, open };
  }

  test("says where each workshop's shell would open, rung by rung, and when it cannot tell", async () => {
    const repo = mkdtempSync(join(tmpdir(), "aldea-repo-"));
    cleanup.push(() => rmSync(repo, { recursive: true, force: true }));
    Bun.spawnSync(["git", "init", "-q", repo]);
    mkdirSync(join(repo, "src"));
    const sheetPath = tempHome();
    const { workspace, ready, where } = withShells(
      [
        { id: "t", project: "tenaza" },
        { id: "y", project: "yunque" },
        { id: "f", project: "fragua" },
        { id: "r", project: repo },
        { id: "a", project: "aldea" },
      ],
      `[aldea]\npath = "${sheetPath}"\n`,
    );
    await ready();
    expect((await where("aldea")).body).toEqual({ cwd: sheetPath, from: "path" });
    expect((await where(repo)).body).toEqual({ cwd: realpathSync(repo), from: "session" });
    expect((await where("tenaza")).body).toEqual({ cwd: join(workspace, "repos", "tenaza"), from: "convention" });
    expect((await where("yunque")).body).toEqual({ cwd: workspace, from: "convention" });
    expect((await where("fragua")).body).toEqual({ reason: "no-repo" });
    expect((await where("nowhere")).status).toBe(404);
  });

  test("a git failure resolving the directory answers 502, never a crash or a no-repo", async () => {
    const repo = mkdtempSync(join(tmpdir(), "aldea-repo-"));
    cleanup.push(() => rmSync(repo, { recursive: true, force: true }));
    Bun.spawnSync(["git", "init", "-q", repo]);
    appendFileSync(join(repo, ".git", "config"), "[[[broken\n");
    const { opened, ready, where, open } = withShells([{ id: "r", project: repo }]);
    await ready();
    expect((await where(repo)).status).toBe(502);
    expect((await open(repo)).status).toBe(502);
    expect(opened).toEqual([]);
  });

  test("opens the shell by its name in the resolved directory, reusing a window already open", async () => {
    const { workspace, opened, ready, open } = withShells([{ id: "t", project: "tenaza" }]);
    await ready();
    const response = await open("tenaza");
    expect(response.status).toBe(200);
    expect(((await response.json()) as { window: { id: string } }).window.id).toBe("@9");
    expect(opened).toEqual([{ name: "sh:tenaza", cwd: join(workspace, "repos", "tenaza"), reuse: true }]);
  });

  test("never opens a shell it cannot place, and guards its routes like the others", async () => {
    const { opened, ready, open, where } = withShells([{ id: "f", project: "fragua" }]);
    await ready();
    const refused = await open("fragua");
    expect(refused.status).toBe(409);
    expect(((await refused.json()) as { reason: string }).reason).toBe("no-repo");
    expect((await open("nowhere")).status).toBe(404);
    expect((await open("fragua", { origin: "http://evil.example" })).status).toBe(403);
    expect((await where("fragua", { origin: "http://evil.example" })).status).toBe(403);
    expect(opened).toEqual([]);
    const bare = aldea(fakeTenaza());
    expect((await fetch(`http://127.0.0.1:${bare.port}/api/shell?project=yunque`)).status).toBe(404);
  });
});

describe("SSE framing", () => {
  test("keeps a partial frame in the rest and reads the data of a complete one", () => {
    const { frames, rest } = takeFrames('data: {"a":1}\n\ndata: {"b"');
    expect(frames).toEqual(['data: {"a":1}']);
    expect(rest).toBe('data: {"b"');
    expect(frameData(frames[0]!)).toBe('{"a":1}');
  });

  test("a comment-only frame carries no data", () => {
    expect(frameData(": keep-alive")).toBeUndefined();
  });
});

describe("the workshop endpoints", () => {
  function withWorkspace() {
    const root = tempHome();
    mkdirSync(join(root, ".yun", "handoffs"), { recursive: true });
    writeFileSync(join(root, ".yun", "handoffs", "handoff-yunque-x.md"), "# Handoff: x\n\n## Marching order\n\n1. Go\n");
    const running = startServer({ port: 0, tenazaUrl: fakeTenaza(), page: new Response("page"), retryMs: 20, workshop: { workspace: root } });
    cleanup.push(running.stop);
    return `http://127.0.0.1:${running.server.port}`;
  }

  async function workshop(base: string, query: string) {
    const deadline = Date.now() + 3000;
    for (;;) {
      const response = await fetch(`${base}/api/workshop${query}`);
      if (response.status !== 503 || Date.now() > deadline) return response;
      await Bun.sleep(30);
    }
  }

  test("serves a project's notebook once Tenaza's board has arrived, and 404s an unknown one", async () => {
    const base = withWorkspace();
    const found = await workshop(base, "?project=yunque");
    expect(found.status).toBe(200);
    const payload = (await found.json()) as { notebook: { efforts: { items: { file: string; firstStep: string }[] } } };
    expect(payload.notebook.efforts.items).toMatchObject([{ file: "handoff-yunque-x.md", firstStep: "Go" }]);
    expect((await workshop(base, "?project=nope")).status).toBe(404);
  });

  test("serves the plates once the board has arrived, and refuses a foreign Origin", async () => {
    const base = withWorkspace();
    const deadline = Date.now() + 3000;
    let response = await fetch(`${base}/api/plates`);
    while (response.status === 503 && Date.now() < deadline) {
      await Bun.sleep(30);
      response = await fetch(`${base}/api/plates`);
    }
    expect(response.status).toBe(200);
    expect(await response.json()).toBeObject();
    expect((await fetch(`${base}/api/plates`, { headers: { origin: "http://evil.example" } })).status).toBe(403);
  });

  test("serves a baton whole, refuses a path, and refuses a foreign Origin", async () => {
    const base = withWorkspace();
    expect(await (await fetch(`${base}/api/baton?file=handoff-yunque-x.md`)).text()).toContain("Marching order");
    expect((await fetch(`${base}/api/baton?file=..%2Fsecret.md`)).status).toBe(404);
    expect((await fetch(`${base}/api/baton?file=handoff-yunque-x.md`, { headers: { origin: "http://evil.example" } })).status).toBe(403);
    expect((await fetch(`${base}/api/workshop?project=yunque`, { headers: { origin: "http://evil.example" } })).status).toBe(403);
  });
});

describe("the PR action endpoint", () => {
  function withRepo(listed: unknown[], locked = true) {
    const home = tempHome();
    writeFileSync(join(home, "talleres.toml"), '[yunque]\nrepo = "me/yunque"\n');
    const calls: string[] = [];
    const running = startServer({
      port: 0,
      tenazaUrl: fakeTenaza(),
      page: new Response("page"),
      retryMs: 20,
      world: { home },
      workshop: {
        listPulls: async () => listed,
        lockChecker: async () => locked,
        pullActions: {
          addLabel: async (repo, number, label) => void calls.push(`label ${repo}#${number} ${label}`),
          merge: async (repo, number) => void calls.push(`merge ${repo}#${number}`),
        },
      },
    });
    cleanup.push(running.stop);
    const base = `http://127.0.0.1:${running.server.port}`;
    const post = async (body: unknown, headers: Record<string, string> = {}) => {
      const deadline = Date.now() + 3000;
      for (;;) {
        const response = await fetch(`${base}/api/pull`, { method: "POST", body: JSON.stringify(body), headers });
        if (response.status !== 503 || Date.now() > deadline) return response;
        await Bun.sleep(30);
      }
    };
    return { post, calls, base };
  }

  const listing = (conclusion: string) => [
    { number: 7, title: "t", url: "u", isDraft: false, labels: [], statusCheckRollup: [{ status: "COMPLETED", conclusion }] },
  ];

  test("runs an action, refuses a red merge with its reason, and refuses a bad body", async () => {
    const ok = withRepo(listing("SUCCESS"));
    expect((await ok.post({ project: "yunque", number: 7, action: "merge" })).status).toBe(200);
    expect(ok.calls).toEqual(["merge me/yunque#7"]);
    expect((await ok.post({ project: "yunque", number: 7 })).status).toBe(400);

    const bad = withRepo(listing("FAILURE"));
    const refused = await bad.post({ project: "yunque", number: 7, action: "merge" });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: "checks are fail" });
    expect(bad.calls).toEqual([]);
  });

  test("sends to Fragua only where the repo has its lock, and says so where it has none", async () => {
    const unlocked = withRepo(listing("FAILURE"), false);
    const refused = await unlocked.post({ project: "yunque", number: 7, action: "fragua" });
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ error: "Fragua is not installed on me/yunque: no .fragua/lock" });
    expect(unlocked.calls).toEqual([]);

    const locked = withRepo(listing("FAILURE"));
    expect((await locked.post({ project: "yunque", number: 7, action: "fragua" })).status).toBe(200);
    expect(locked.calls).toEqual(["label me/yunque#7 agent:review"]);
  });

  test("refuses a foreign Origin and any method but POST", async () => {
    const { post, calls, base } = withRepo(listing("SUCCESS"));
    expect((await post({ project: "yunque", number: 7, action: "fragua" }, { origin: "http://evil.example" })).status).toBe(403);
    expect((await fetch(`${base}/api/pull`)).status).toBe(405);
    expect(calls).toEqual([]);
  });
});
