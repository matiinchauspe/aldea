/**
 * Key-to-echo latency in the terminal panel, village drawing vs. draw loop paused.
 *
 *   bun scripts/typing-latency.ts [--samples 150] [--rounds 2] [--port 5192] [--no-webgl] [--headed]
 *
 * The tmux window runs `cat`, so the numbers time the browser and the pty bridge, never an agent.
 *
 * A sample starts at the keydown's own timestamp, which predates any main-thread wait, and ends at
 * the first task after the frame that drew the echo. It never reads the screen, so it holds for
 * every xterm renderer.
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Page } from "playwright-core";

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string, fallback: number) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? Number(args[at + 1]) : fallback;
};
const SAMPLES = option("samples", 150);
const ROUNDS = option("rounds", 2);
const PORT = option("port", Number(process.env.ALDEA_PORT ?? 5192));
const PROJECTS = 60;
const SESSIONS = 120;

// tmux reports a pane's resolved path, and the temp dir on macOS sits behind a symlink.
const root = realpathSync(mkdtempSync(join(tmpdir(), "aldea-latency-")));
const home = join(root, "home");
const echoDir = join(root, "echo");
mkdirSync(home);
mkdirSync(echoDir);
writeFileSync(join(home, "talleres.toml"), Array.from({ length: 6 }, (_, i) => `[p${i + 1}]\ncolor = "#${((i * 0x2f5a3) & 0xffffff).toString(16).padStart(6, "0")}"\n`).join("\n"));

const socket = `aldea-latency-${process.pid}`;
const tmux = (...rest: string[]) => Bun.spawnSync(["tmux", "-L", socket, ...rest], { env: { ...process.env, TMUX: undefined } });

/** Session 0 runs in the echo window and is the only one waiting, so `N` opens exactly that window. */
const waiting = new Set(["s000"]);
const listeners = new Set<ReadableStreamDefaultController<Uint8Array>>();
const encoder = new TextEncoder();
function board() {
  const now = Date.now();
  const sessions = Array.from({ length: SESSIONS }, (_, i) => {
    const id = `s${String(i).padStart(3, "0")}`;
    const at = new Date(now - 2000).toISOString();
    return {
      id,
      project: i === 0 ? echoDir : `p${(i % PROJECTS) + 1}`,
      ticket: `T-${i}`,
      lastEventTs: at,
      contextTokens: 30_000 + i * 700,
      lastTool: { name: i % 3 === 0 ? "Bash" : "Edit", ts: at },
      ...(waiting.has(id) && { turnWait: { since: at } }),
    };
  });
  return encoder.encode(`data: ${JSON.stringify({ sessions, policy: { stallMinutes: 10, contextThresholdTokens: 150_000 } })}\n\n`);
}
const push = () => {
  const frame = board();
  for (const listener of listeners) {
    try {
      listener.enqueue(frame);
    } catch {
      listeners.delete(listener);
    }
  }
};
const tenaza = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  idleTimeout: 0,
  fetch(request) {
    if (new URL(request.url).pathname !== "/events") return new Response("Not found", { status: 404 });
    let mine: ReadableStreamDefaultController<Uint8Array>;
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          mine = controller;
          listeners.add(controller);
          controller.enqueue(board());
        },
        cancel() {
          listeners.delete(mine);
        },
      }),
      { headers: { "content-type": "text/event-stream" } },
    );
  },
});
// Fresh timestamps keep every session short of the stall line however long the run takes.
const refresh = setInterval(push, 60_000);

let app: ReturnType<typeof Bun.spawn> | undefined;
let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
async function stop() {
  clearInterval(refresh);
  await browser?.close().catch(() => {});
  app?.kill();
  await app?.exited;
  tenaza.stop(true);
  // kill-server leaves the socket file behind in tmux's temp dir.
  const socketPath = tmux("display-message", "-p", "#{socket_path}").stdout.toString().trim();
  tmux("kill-server");
  if (socketPath) rmSync(socketPath, { force: true });
  rmSync(root, { recursive: true, force: true });
}
process.on("SIGINT", () => void stop().then(() => process.exit(130)));

/** Installed before the page's own code, so the app's terminal socket is the instrumented one. */
function instrument() {
  type Pending = { key: string; down: number; sent?: number; echo?: number };
  const lat = { pending: undefined as Pending | undefined, samples: [] as { total: number; input: number; bridge: number; draw: number }[], frames: [] as number[] };
  (window as unknown as { __lat: typeof lat }).__lat = lat;
  addEventListener(
    "keydown",
    (event) => {
      if (event.key.length === 1) lat.pending = { key: event.key, down: event.timeStamp };
    },
    true,
  );
  const decoder = new TextDecoder();
  const Native = WebSocket;
  class Measured extends Native {
    readonly terminal: boolean;
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      this.terminal = String(url).includes("/api/terminal?");
    }
    override send(data: string | ArrayBufferLike | Blob | ArrayBufferView) {
      const p = lat.pending;
      if (this.terminal && p && p.sent === undefined && data === p.key) p.sent = performance.now();
      super.send(data);
    }
    override set onmessage(handler: ((this: WebSocket, ev: MessageEvent) => unknown) | null) {
      super.onmessage = !handler
        ? null
        : (event: MessageEvent) => {
            handler.call(this, event);
            const p = lat.pending;
            if (!this.terminal || !p || p.sent === undefined || p.echo !== undefined) return;
            if (!decoder.decode(event.data as ArrayBuffer).includes(p.key)) return;
            p.echo = performance.now();
            // xterm parses a write that follows input at once and asks for its render on the next frame;
            // this frame callback is queued after that one, and the channel task runs once the frame is out.
            requestAnimationFrame(() => {
              const channel = new MessageChannel();
              channel.port1.onmessage = () => {
                const painted = performance.now();
                lat.samples.push({ total: painted - p.down, input: p.sent! - p.down, bridge: p.echo! - p.sent!, draw: painted - p.echo! });
                lat.pending = undefined;
              };
              channel.port2.postMessage(0);
            });
          };
    }
    override get onmessage() {
      return super.onmessage;
    }
  }
  window.WebSocket = Measured as typeof WebSocket;

  // The village draws on the one canvas that asks for a 2D context every frame.
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...rest: Parameters<typeof getContext>) {
    if (rest[0] === "2d" && this.closest(".world")) lat.frames.push(performance.now());
    return getContext.apply(this, rest) as ReturnType<typeof getContext>;
  } as typeof getContext;
}

type Sample = { total: number; input: number; bridge: number; draw: number };
type Stats = { median: number; p95: number };
const percentile = (values: number[], q: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!;
};
const stats = (values: number[]): Stats => ({ median: percentile(values, 0.5), p95: percentile(values, 0.95) });

async function openEcho(page: Page) {
  await page.goto(`http://127.0.0.1:${PORT}/?time=12:00`);
  await page.waitForFunction(() => document.querySelector(".chip-alert b")?.textContent === "1", undefined, { timeout: 20_000 });
  await page.keyboard.press("n");
  await page.waitForSelector(".terminal-panel .xterm", { timeout: 10_000 });
  await page.waitForFunction(() => document.activeElement?.classList.contains("xterm-helper-textarea"), undefined, { timeout: 10_000 });
  await page.waitForTimeout(1500);
}

async function sample(page: Page, count: number): Promise<{ samples: Sample[]; frameMs: number }> {
  const letters = "abcdefghijklmnopqrstuvwxyz";
  await page.evaluate(() => {
    const lat = (window as unknown as { __lat: { samples: unknown[]; frames: number[] } }).__lat;
    lat.samples = [];
    lat.frames = [];
  });
  for (let i = 0; i < count; i++) {
    if (i > 0 && i % 60 === 0) {
      await page.keyboard.press("Enter");
      await page.waitForTimeout(250);
    }
    await page.keyboard.press(letters[i % letters.length]!);
    await page.waitForFunction((n) => (window as unknown as { __lat: { samples: unknown[] } }).__lat.samples.length >= n, i + 1, { polling: 5, timeout: 5000 });
    // Irregular gaps keep the presses from locking onto the frame clock.
    await page.waitForTimeout(40 + Math.random() * 80);
  }
  await page.keyboard.press("Enter");
  return page.evaluate(() => {
    const lat = (window as unknown as { __lat: { samples: Sample[]; frames: number[] } }).__lat;
    const span = lat.frames.length > 1 ? lat.frames.at(-1)! - lat.frames[0]! : 0;
    return { samples: lat.samples, frameMs: lat.frames.length > 1 ? span / (lat.frames.length - 1) : Number.NaN };
  });
}

async function waitingShows(page: Page): Promise<number> {
  // The chip changes in the same commit that hands the canvas its new village, before that frame runs.
  await page.evaluate(() => {
    const lat = (window as unknown as { __lat: { frames: number[]; heard?: number } }).__lat;
    lat.frames = [];
    const chip = document.querySelector(".chip-alert")!;
    new MutationObserver((_, observer) => {
      if (chip.querySelector("b")?.textContent !== "2") return;
      lat.heard = performance.now();
      observer.disconnect();
    }).observe(chip, { subtree: true, childList: true, characterData: true });
  });
  waiting.add("s007");
  const pushed = Date.now();
  push();
  const shown = await page.waitForFunction(
    () => {
      const lat = (window as unknown as { __lat: { frames: number[]; heard?: number } }).__lat;
      if (lat.heard === undefined) return false;
      const drawn = lat.frames.find((t) => t > lat.heard!);
      return drawn === undefined ? false : performance.timeOrigin + drawn;
    },
    undefined,
    { polling: 5, timeout: 5000 },
  );
  waiting.delete("s007");
  push();
  return ((await shown.jsonValue()) as number) - pushed;
}

const ms = (n: number) => `${n.toFixed(1)} ms`;
try {
  tmux("-f", "/dev/null", "new-session", "-d", "-s", "aldea", "-n", "echo", "-c", echoDir, "cat");
  tmux("set-option", "-g", "status", "off");
  app = Bun.spawn(["bun", "src/server/main.ts"], {
    cwd: join(import.meta.dir, ".."),
    env: {
      ...process.env,
      ALDEA_PORT: String(PORT),
      ALDEA_HOME: home,
      TENAZA_URL: `http://127.0.0.1:${tenaza.port}`,
      ALDEA_TMUX_SOCKET: socket,
      ALDEA_TMUX_SESSION: "aldea",
      ALDEA_COMMITS: join(root, "commits.json"),
    },
    stdout: "ignore",
    stderr: "inherit",
  });
  writeFileSync(join(root, "commits.json"), "{}");
  for (let tries = 0; ; tries++) {
    if (await fetch(`http://127.0.0.1:${PORT}/`).then((r) => r.ok, () => false)) break;
    if (tries > 100) throw new Error(`the app never answered on ${PORT}`);
    await Bun.sleep(100);
  }

  browser = await chromium.launch({ channel: "chrome", headless: !flag("headed"), args: flag("no-webgl") ? ["--disable-webgl", "--disable-webgl2"] : [] });
  const conditions = [
    { name: "village drawing", reducedMotion: "no-preference" as const },
    { name: "draw loop paused", reducedMotion: "reduce" as const },
  ];
  const results = new Map<string, { samples: Sample[]; frames: number[] }>();
  let renderer = "";
  for (let round = 0; round < ROUNDS; round++) {
    for (const condition of round % 2 === 0 ? conditions : [...conditions].reverse()) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, reducedMotion: condition.reducedMotion });
      await context.addInitScript(instrument);
      const page = await context.newPage();
      await openEcho(page);
      renderer ||= await page.evaluate(() => (document.querySelector(".terminal-panel .xterm canvas") ? "webgl" : "dom"));
      const { samples, frameMs } = await sample(page, Math.ceil(SAMPLES / ROUNDS));
      const slot = results.get(condition.name) ?? { samples: [], frames: [] };
      slot.samples.push(...samples);
      if (Number.isFinite(frameMs)) slot.frames.push(frameMs);
      results.set(condition.name, slot);
      if (condition.reducedMotion === "no-preference" && round === 0) console.log(`waiting session drawn ${ms(await waitingShows(page))} after the push, terminal focused`);
      await context.close();
    }
  }

  console.log(`xterm renderer: ${renderer}; ${SESSIONS} sessions across ${PROJECTS} projects; ${SAMPLES} presses per condition\n`);
  for (const [name, { samples, frames }] of results) {
    const parts = (["total", "input", "bridge", "draw"] as const).map((k) => {
      const s = stats(samples.map((x) => x[k]));
      return `${k} ${ms(s.median)} / ${ms(s.p95)}`;
    });
    const frame = frames.length ? ` · village frame every ${ms(frames.reduce((a, b) => a + b, 0) / frames.length)}` : " · village idle";
    console.log(`${name.padEnd(17)} median / p95 — ${parts.join(" · ")}${frame}`);
  }
} finally {
  await stop();
}
