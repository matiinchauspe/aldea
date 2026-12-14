import { afterEach, describe, expect, test } from "bun:test";
import { board } from "../model/fixtures";
import { startServer, type VillageMessage } from "./server";
import { frameData, takeFrames } from "./tenaza";

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

function fakeTenaza() {
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 0,
    fetch(request) {
      if (new URL(request.url).pathname !== "/events") return new Response("no", { status: 404 });
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(`data: ${JSON.stringify({ v: 1, ...board })}\n\n`));
        },
      });
      return new Response(body, { headers: { "content-type": "text/event-stream" } });
    },
  });
  cleanup.push(() => void server.stop(true));
  return `http://127.0.0.1:${server.port}`;
}

function aldea(tenazaUrl: string) {
  const running = startServer({ port: 0, tenazaUrl, page: new Response("page"), retryMs: 20 });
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
    expect(message.village.workshops.map((w) => w.name)).toEqual(["reservee", "tenaza", "yunque"]);
    expect(message.village.apprentices).toHaveLength(5);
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
