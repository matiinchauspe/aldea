import { parseResize } from "../terminal/protocol";
import type { TerminalHost, TerminalViewer } from "../terminal/host";
import { createApprentices, type ApprenticeOptions } from "./apprentice";
import { watchBoard } from "./tenaza";
import { createWorkshopService, type WorkshopOptions } from "./workshop";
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
  /** The village's other sources; without them the village is Tenaza's board alone. */
  world?: Pick<WorldOptions, "home" | "commitCount" | "pollMs">;
  workshop?: WorkshopOptions;
  /** Needs `terminals`; without them the create route answers 404. */
  apprentice?: ApprenticeOptions;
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
  const clients = new Set<ReadableStreamDefaultController<Uint8Array>>();
  let latest: string | undefined;

  const publish = (message: VillageMessage) => {
    const json = JSON.stringify(message);
    if (json === latest) return;
    latest = json;
    const frame = encoder.encode(`data: ${json}\n\n`);
    for (const client of clients) client.enqueue(frame);
  };

  const workshops = createWorkshopService(options.workshop ?? {});
  const apprentices = options.terminals && createApprentices(options.terminals, options.apprentice ?? {});
  const stop = new AbortController();
  const world = createWorld({ ...options.world, onChange: publish });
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

  const server = Bun.serve<TerminalSocket, "/" | "/api/terminals" | "/api/terminals/elsewhere" | "/api/terminal" | "/api/apprentice" | "/api/village" | "/api/workshop" | "/api/totals" | "/api/plates" | "/api/baton" | "/api/pull">({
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
        if (!apprentices) return new Response("Not found", { status: 404 });
        if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        const snapshot = world.snapshot();
        if (!snapshot) return Response.json({ error: "Tenaza is down" }, { status: 503 });
        const body = (await request.json().catch(() => undefined)) as Record<string, unknown> | undefined;
        const { project, ticket } = body ?? {};
        if (typeof project !== "string" || typeof ticket !== "string")
          return Response.json({ error: "Expected project and ticket" }, { status: 400 });
        if (!snapshot.village.workshops.some((w) => w.project === project))
          return Response.json({ error: "No such workshop" }, { status: 404 });
        const created = await apprentices.create(project, ticket, world.liveIds());
        if (!created.ok) return Response.json({ error: created.error }, { status: created.status });
        world.addSpawn(created.spawn);
        return Response.json({ window: created.window });
      },
      "/api/workshop": async (request) => {
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        const snapshot = world.snapshot();
        if (!snapshot) return new Response("Tenaza is down", { status: 503 });
        const params = new URL(request.url).searchParams;
        const payload = await workshops.workshop(snapshot, params.get("project") ?? undefined, params.has("refresh"));
        return payload ? Response.json(payload) : new Response("No such workshop", { status: 404 });
      },
      "/api/totals": async (request) => {
        if (foreignOrigin(request, server.port ?? options.port)) return new Response("Forbidden", { status: 403 });
        const snapshot = world.snapshot();
        if (!snapshot) return new Response("Tenaza is down", { status: 503 });
        return Response.json(await workshops.totals(snapshot));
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
        let beat: ReturnType<typeof setInterval>;
        let self: ReadableStreamDefaultController<Uint8Array>;
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            self = controller;
            clients.add(controller);
            if (latest !== undefined) controller.enqueue(encoder.encode(`data: ${latest}\n\n`));
            beat = setInterval(() => controller.enqueue(encoder.encode(": keep-alive\n\n")), HEARTBEAT_MS);
          },
          cancel() {
            clearInterval(beat);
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
        void ws.data.viewer?.then(
          (viewer) => (resize ? viewer.resize(resize.cols, resize.rows) : viewer.write(message)),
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
      for (const client of clients) client.close();
      clients.clear();
      void server.stop(true);
    },
  };
}
