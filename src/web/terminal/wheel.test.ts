import { describe, expect, test } from "bun:test";
import { scrollMessage } from "../../terminal/protocol";
import { wheelLines, wheelScroller } from "./wheel";

describe("wheelLines", () => {
  test("pixels are divided by the cell height, lines pass through, pages are screens", () => {
    expect(wheelLines({ deltaY: -100, deltaMode: 0 }, 20, 30)).toBe(-5);
    expect(wheelLines({ deltaY: 3, deltaMode: 1 }, 20, 30)).toBe(3);
    expect(wheelLines({ deltaY: -1, deltaMode: 2 }, 20, 30)).toBe(-30);
  });
});

describe("wheelScroller", () => {
  function setup() {
    const sent: string[] = [];
    const frames: (() => void)[] = [];
    const scroller = wheelScroller({
      send: (message) => sent.push(message),
      size: () => ({ cellHeight: 20, rows: 30 }),
      frame: (callback) => frames.push(callback),
      cancel: () => {},
    });
    const wheel = (deltaY: number, ctrlKey = false) => {
      const event = { deltaY, deltaMode: 0, ctrlKey, prevented: false, preventDefault: () => (event.prevented = true) };
      return { handled: scroller.onWheel(event), event };
    };
    const flush = () => frames.splice(0).forEach((run) => run());
    return { sent, wheel, flush };
  }

  test("a plain wheel is taken from xterm and the browser, and sent as one scroll per frame", () => {
    const { sent, wheel, flush } = setup();
    const first = wheel(-60);
    const second = wheel(-40);
    expect([first.handled, second.handled]).toEqual([false, false]);
    expect(first.event.prevented && second.event.prevented).toBe(true);
    flush();
    expect(sent).toEqual([scrollMessage(-5)]);
  });

  test("Ctrl+wheel, which is also a trackpad pinch, is left to the browser's zoom and sends nothing", () => {
    const { sent, wheel, flush } = setup();
    const { handled, event } = wheel(-100, true);
    expect(handled).toBe(false);
    expect(event.prevented).toBe(false);
    flush();
    expect(sent).toEqual([]);
  });
});
