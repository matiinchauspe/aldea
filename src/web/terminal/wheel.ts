import { scrollMessage } from "../../terminal/protocol";

const LINE = 1;
const PAGE = 2;

export function wheelLines(wheel: { deltaY: number; deltaMode: number }, cellHeight: number, rows: number): number {
  if (wheel.deltaMode === LINE) return wheel.deltaY;
  if (wheel.deltaMode === PAGE) return wheel.deltaY * rows;
  return wheel.deltaY / cellHeight;
}

interface Wheel {
  deltaY: number;
  deltaMode: number;
  ctrlKey: boolean;
  preventDefault(): void;
}

interface Options {
  send(message: string): void;
  size(): { cellHeight: number; rows: number };
  frame(callback: () => void): number;
  cancel(frame: number): void;
}

/**
 * xterm's custom wheel handler. tmux uses the alternate screen, so xterm has no history and, handed
 * the wheel back, would send ↑/↓ to the program. Returning false keeps it from that.
 */
export function wheelScroller({ send, size, frame, cancel }: Options) {
  let pending = 0;
  let scheduled = 0;
  return {
    onWheel(wheel: Wheel): boolean {
      // A trackpad pinch arrives as Ctrl+wheel too; both are the browser's zoom.
      if (wheel.ctrlKey) return false;
      wheel.preventDefault();
      const { cellHeight, rows } = size();
      pending += wheelLines(wheel, cellHeight, rows);
      // Once per frame, since each message runs a tmux command.
      scheduled ||= frame(() => {
        scheduled = 0;
        const lines = Math.trunc(pending);
        pending -= lines;
        if (lines) send(scrollMessage(lines));
      });
      return false;
    },
    stop: () => cancel(scheduled),
  };
}
