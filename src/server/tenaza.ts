import { parseBoard, type Board } from "../model/board";

export function takeFrames(buffer: string): { frames: string[]; rest: string } {
  const parts = buffer.replace(/\r\n/g, "\n").split("\n\n");
  const rest = parts.pop() ?? "";
  return { frames: parts, rest };
}

export function frameData(frame: string): string | undefined {
  const lines = frame
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).replace(/^ /, ""));
  return lines.length > 0 ? lines.join("\n") : undefined;
}

export interface BoardWatch {
  onBoard(board: Board): void;
  /** Fires when the daemon is unreachable or the stream ends; the retry is already scheduled. */
  onDown(): void;
}

/** The daemon restarts independently of aldea, so every drop reconnects and the page recovers without a reload. */
export async function watchBoard(
  url: string,
  watch: BoardWatch,
  signal: AbortSignal,
  retryMs = 2000,
): Promise<void> {
  while (!signal.aborted) {
    try {
      const response = await fetch(`${url}/events`, { signal, headers: { accept: "text/event-stream" } });
      if (!response.ok || !response.body) throw new Error(`Tenaza answered ${response.status}`);
      const decoder = new TextDecoder();
      let buffer = "";
      for await (const chunk of response.body) {
        buffer += decoder.decode(chunk, { stream: true });
        const { frames, rest } = takeFrames(buffer);
        buffer = rest;
        for (const frame of frames) {
          const data = frameData(frame);
          if (data === undefined) continue;
          let parsed: unknown;
          try {
            parsed = JSON.parse(data);
          } catch {
            continue;
          }
          const board = parseBoard(parsed);
          if (board) watch.onBoard(board);
        }
      }
    } catch {
    }
    if (signal.aborted) return;
    watch.onDown();
    await new Promise((resolve) => setTimeout(resolve, retryMs));
  }
}
