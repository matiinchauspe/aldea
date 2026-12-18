import { describe, expect, test } from "bun:test";
import { parseResize, parseScroll, resizeMessage, scrollMessage } from "./protocol";

describe("terminal protocol", () => {
  test("a scroll message round-trips in both directions and is not a resize", () => {
    expect(parseScroll(scrollMessage(-4))).toBe(-4);
    expect(parseScroll(scrollMessage(7))).toBe(7);
    expect(parseResize(scrollMessage(7))).toBeUndefined();
    expect(parseScroll(resizeMessage(80, 24))).toBeUndefined();
  });

  test("typed text is never read as a scroll", () => {
    expect(parseScroll("scroll:3")).toBeUndefined();
    expect(parseScroll("\u0000scroll:3 and more")).toBeUndefined();
  });
});
