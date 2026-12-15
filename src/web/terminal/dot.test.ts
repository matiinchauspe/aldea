import { describe, expect, test } from "bun:test";
import { dotOf } from "./dot";

describe("dotOf", () => {
  test("a waiting session is red, a working one green", () => {
    expect(dotOf("waiting", false)).toBe("waiting");
    expect(dotOf("working", false)).toBe("working");
  });

  test("stalled, ended and unknown sessions are grey", () => {
    expect(dotOf("stalled", false)).toBe("idle");
    expect(dotOf("ended", false)).toBe("idle");
    expect(dotOf(undefined, false)).toBe("idle");
  });

  test("a terminal whose connection closed is grey whatever the board last said", () => {
    expect(dotOf("working", true)).toBe("idle");
    expect(dotOf("waiting", true)).toBe("idle");
  });
});
