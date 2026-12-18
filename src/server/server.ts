import { parseResize, parseScroll } from "../terminal/protocol";
import type { TerminalHost, TerminalViewer } from "../terminal/host";
import { createApprentices, type ApprenticeOptions } from "./apprentice";
import { createShells, type ShellOptions } from "./shell";
import { watchBoard } from "./tenaza";
import { createWorkshopService, type Snapshot, type WorkshopOptions } from "./workshop";
import { createWorld, type VillageMessage, type WorldOptions } from "./world";

export type { VillageMessage };

export interface ServerOptions {
  port: number;
  tenazaUrl: string;
  /** What `/` serves: the bundled page in `main.ts`, a stub in tests. */
  page: Bun.Serve.Routes<TerminalSocket, "/">["/"];
  /** Without one the terminal routes answer 404. */
  terminals?: TerminalHost;
  development?: boolean;
  retryMs?: number;
  heartbeatMs?: number;
  /** The village's other sources; without them the village is Tenaza's board alone. */
  world?: Pick<WorldOptions, "home" | "commitCount" | "commitTtlMs" | "pollMs">;
  workshop?: WorkshopOptions;
  /** Needs `terminals`; without them the create route answers 404. */
  apprentice?: ApprenticeOptions;
  /** Needs `terminals`; without them the shell route answers 404. */
  shell?: ShellOptions;
}

interface TerminalSocket {
  windowId: string;
  /** A promise so keystrokes that arrive while tmux is still attaching queue in order instead of being dropped. */
  viewer?: Promise<TerminalViewer>;
}

const HEARTBEAT_MS = 15_000;

/** A browser page on another origin could otherwise read the village through DNS rebinding. */
function foreignOrigin(request: Request, port: number): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  return origin !== `http://127.0.0.1:${port}` && origin !== `http://localhost:${port}`;
}

export function startServer(options: ServerOptions) {
  const encoder = new TextEncoder();
  const clients = new Map<ReadableStreamDefaultController<Uint8Array>, ReturnType<typeof setInterval>>();
  let latest: string | undefined;

  const publish = (message: VillageMessage) => {
    const json = JSON.stringify(message);
    if (json === latest) return;
    latest = json;
    const frame = encoder.encode(`data: ${json}\n\n`);
    for (const client of clients.keys()) client.enqueue(frame);
  };

  const workshops = createWorkshopService(options.workshop ?? {});
  const apprentices = options.terminals && createApprentices(options.terminals, options.apprentice ?? {});
  const shells = options.terminals && createShells(options.terminals, options.shell ?? {});
  const stop = new AbortController();
  const world = createWorld({ ...options.world, resolveRepo: workshops.repo, onChange: publish });

  /** The panel's own list, so the agent takes the ticket the human sees first. */
  async function firstFreeTicket(snapshot: Snapshot, project: string): Promise<string | undefined> {
    const payload = await workshops.workshop(snapshot, project, false);
    if (!payload) return undefined;
    const held = world.ticketsHeld();
    return payload.tickets.items.find((ticket) => !held.has(ticket.id))?.id;
  }
  // Choosing a ticket and recording its spawn must not interleave, or two presses take the same ticket.
  let training: Promise<unknown> = Promise.resolve();
  function serial<T>(job: () => Promise<T>): Promise<T> {
    const run = training.then(job);
    training = run.catch(() => {});
    return run;
  }
  void watchBoard(
    options.tenazaUrl,
    {
      onBoard: (board) => world.setBoard(board),
      onDown: () => {
        world.setDown();
        publish({ status: "down" });
      },
    },
    stop.signal,
    options.retryMs,
  );

  const server = Bun.serve<TerminalSocket, "/" | "/api/terminals" | "/api/terminals/elsewhere" | "/api/terminal" | "/api/apprentice" | "/api/shell" | "/api/village" | "/api/workshop" | "/api/plates" | "/api/baton" | "/api/pull">({
    hostname: "127.0.0.1",
    port: options.port,
    development: options.development,
    // An event stream is silent between board changes; the default idle timeout would cut it.
    idleTimeout: 0,
    routes: {
      "/": options.page,
      "/api/terminals": async (request) => {
        const terminals = options.terminals;
        if (!terminals) return new Response("Not found", { status: 404 });
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        return Response.json(await terminals.windows());
      },
      "/api/terminals/elsewhere": async (request) => {
        const terminals = options.terminals;
        if (!terminals) return new Response("Not found", { status: 404 });
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        return Response.json(await terminals.elsewhere());
      },
      "/api/terminal": (request) => {
        if (!options.terminals) return new Response("Not found", { status: 404 });
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        const windowId = new URL(request.url).searchParams.get("window");
        if (!windowId) return new Response("Missing window", { status: 400 });
        if (!server.upgrade(request, { data: { windowId } })) return new Response("Expected a websocket", { status: 426 });
      },
      "/api/apprentice": async (request) => {
        if (request.method === "GET") {
          if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
          return Response.json(apprentices ? await apprentices.readiness() : { ready: false, reason: "tmux" });
        }
        if (!apprentices) return new Response("Not found", { status: 404 });
        if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        const snapshot = world.snapshot();
        if (!snapshot) return Response.json({ error: "Tenaza is down" }, { status: 503 });
        const body = (await request.json().catch(() => undefined)) as Record<string, unknown> | undefined;
        const { project, ticket, baton } = body ?? {};
        if (
          typeof project !== "string" ||
          (ticket !== undefined && typeof ticket !== "string") ||
          (baton !== undefined && (typeof baton !== "string" || ticket !== undefined))
        )
          return Response.json({ error: "Expected a project, and a ticket, a baton or neither" }, { status: 400 });
        if (!snapshot.village.workshops.some((w) => w.project === project))
          return Response.json({ error: "No such workshop" }, { status: 404 });
        const where = { project, folder: workshops.folder(snapshot.sheet.get(project), project) };
        if (baton !== undefined) {
          const created = await serial(async () => {
            const created = await apprentices.resume(where, baton, world.liveIds());
            if (created.ok) world.addSpawn(created.spawn);
            return created;
          });
          return created.ok ? Response.json({ window: created.window }) : Response.json({ error: created.error }, { status: created.status });
        }
        const { created, chosen } = await serial(async () => {
          const chosen = ticket ?? (await firstFreeTicket(snapshot, project));
          const created = await apprentices.create(where, chosen, world.liveIds());
          if (created.ok) world.addSpawn(created.spawn);
          return { created, chosen };
        });
        if (!created.ok) return Response.json({ error: created.error }, { status: created.status });
        return Response.json({ window: created.window, ...(chosen !== undefined && { ticket: chosen }) });
      },
      "/api/shell": async (request) => {
        if (!shells) return new Response("Not found", { status: 404 });
        if (request.method !== "GET" && request.method !== "POST") return new Response("Method not allowed", { status: 405 });
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        const snapshot = world.snapshot();
        if (!snapshot) return Response.json({ error: "Tenaza is down" }, { status: 503 });
        if (request.method === "GET") {
          try {
            const dir = await shells.resolve(snapshot, new URL(request.url).searchParams.get("project") ?? "");
            return dir ? Response.json(dir) : Response.json({ error: "No such workshop" }, { status: 404 });
          } catch (error) {
            return Response.json({ error: error instanceof Error ? error.message : String(error) }, { status: 502 });
          }
        }
        const body = (await request.json().catch(() => undefined)) as Record<string, unknown> | undefined;
        if (typeof body?.project !== "string") return Response.json({ error: "Expected a project" }, { status: 400 });
        const opened = await shells.open(snapshot, body.project);
        if (opened.ok) return Response.json({ window: opened.window });
        const { ok: _, status, ...reply } = opened;
        return Response.json(reply, { status });
      },
      "/api/workshop": async (request) => {
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        const snapshot = world.snapshot();
        if (!snapshot) return new Response("Tenaza is down", { status: 503 });
        const params = new URL(request.url).searchParams;
        const payload = await workshops.workshop(snapshot, params.get("project") ?? undefined, params.has("refresh"));
        return payload ? Response.json(payload) : new Response("No such workshop", { status: 404 });
      },
      "/api/plates": async (request) => {
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        const snapshot = world.snapshot();
        if (!snapshot) return new Response("Tenaza is down", { status: 503 });
        return Response.json(await workshops.plates(snapshot));
      },
      "/api/pull": async (request) => {
        if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        const snapshot = world.snapshot();
        if (!snapshot) return Response.json({ error: "Tenaza is down" }, { status: 503 });
        const body = (await request.json().catch(() => undefined)) as Record<string, unknown> | undefined;
        const { project, number, action } = body ?? {};
        if (typeof project !== "string" || !Number.isInteger(number) || (action !== "fragua" && action !== "merge"))
          return Response.json({ error: "Expected project, number and action" }, { status: 400 });
        const result = await workshops.actOnPull(snapshot, project, number as number, action);
        return result.ok ? Response.json({ ok: true }) : Response.json({ error: result.error }, { status: result.status });
      },
      "/api/baton": (request) => {
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        const text = workshops.baton(new URL(request.url).searchParams.get("file") ?? "");
        return text === undefined ? new Response("No such baton", { status: 404 }) : new Response(text, { headers: { "content-type": "text/plain; charset=utf-8" } });
      },
      "/api/village": (request) => {
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        let self: ReadableStreamDefaultController<Uint8Array>;
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            self = controller;
            if (latest !== undefined) controller.enqueue(encoder.encode(`data: ${latest}\n\n`));
            const beat = setInterval(() => controller.enqueue(encoder.encode(": keep-alive\n\n")), options.heartbeatMs ?? HEARTBEAT_MS);
            clients.set(controller, beat);
          },
          cancel() {
            clearInterval(clients.get(self));
            clients.delete(self);
          },
        });
        return new Response(body, {
          headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
        });
      },
    },
    fetch: () => new Response("Not found", { status: 404 }),
    websocket: {
      open(ws) {
        const viewer = options.terminals!.attach(ws.data.windowId, {
          onData: (bytes) => ws.send(bytes),
          onExit: () => ws.close(),
        });
        ws.data.viewer = viewer;
        viewer.catch(() => ws.close(1011, "no such window"));
      },
      message(ws, message) {
        const resize = typeof message === "string" ? parseResize(message) : undefined;
        const scroll = typeof message === "string" ? parseScroll(message) : undefined;
        void ws.data.viewer?.then(
          (viewer) => {
            if (resize) viewer.resize(resize.cols, resize.rows);
            else if (scroll !== undefined) viewer.scroll(scroll);
            else viewer.write(message);
          },
          () => {},
        );
      },
      close(ws) {
        void ws.data.viewer?.then((viewer) => viewer.close(), () => {});
      },
    },
  });

  return {
    server,
    stop() {
      stop.abort();
      world.stop();
      for (const [client, beat] of clients) {
        clearInterval(beat);
        client.close();
      }
      clients.clear();
      void server.stop(true);
    },
  };
}
