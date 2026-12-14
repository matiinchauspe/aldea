import { buildVillage, type Village } from "../model/village";
import { watchBoard } from "./tenaza";

export type VillageMessage = { status: "up"; village: Village } | { status: "down" };

export interface ServerOptions {
  port: number;
  tenazaUrl: string;
  /** What `/` serves: the bundled page in `main.ts`, a stub in tests. */
  page: Bun.Serve.Routes<undefined, "/">["/"];
  development?: boolean;
  retryMs?: number;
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

  const stop = new AbortController();
  void watchBoard(
    options.tenazaUrl,
    {
      onBoard: (board) => publish({ status: "up", village: buildVillage(board) }),
      onDown: () => publish({ status: "down" }),
    },
    stop.signal,
    options.retryMs,
  );

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: options.port,
    development: options.development,
    // An event stream is silent between board changes; the default idle timeout would cut it.
    idleTimeout: 0,
    routes: {
      "/": options.page,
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
  });

  return {
    server,
    stop() {
      stop.abort();
      for (const client of clients) client.close();
      clients.clear();
      void server.stop(true);
    },
  };
}
