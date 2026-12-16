import { describe, expect, test } from "bun:test";
import type { TerminalWindow } from "./host";
import { linkFor } from "./link";

const win = (id: string, path: string): TerminalWindow => ({ id, name: id, command: "claude", path });

describe("linkFor", () => {
  test("exactly one window in aldea's session is the apprentice's terminal", () => {
    const mine = win("@1", "/work/reservee");
    expect(linkFor("/work/reservee", [mine, win("@2", "/work/rudy")], [])).toEqual({ window: mine });
  });

  test("a window in a subdirectory still belongs to the project", () => {
    const mine = win("@1", "/work/reservee/api");
    expect(linkFor("/work/reservee", [mine], [])).toEqual({ window: mine });
  });

  test("a sibling directory that merely shares a prefix is not the project", () => {
    expect(linkFor("/work/res", [win("@1", "/work/reservee")], [])).toEqual({ reason: "outside-tmux" });
  });

  test("two windows sharing the directory are ambiguous, never guessed", () => {
    const windows = [win("@1", "/work/reservee"), win("@2", "/work/reservee/api")];
    expect(linkFor("/work/reservee", windows, [])).toEqual({ reason: "ambiguous" });
  });

  test("a window only in another tmux session is elsewhere", () => {
    expect(linkFor("/work/reservee", [win("@1", "/work/rudy")], [win("@9", "/work/reservee")])).toEqual({ reason: "elsewhere" });
  });

  test("no window anywhere on the tmux server is outside tmux", () => {
    expect(linkFor("/work/reservee", [win("@1", "/work/rudy")], [win("@9", "/work/diez")])).toEqual({ reason: "outside-tmux" });
  });

  test("ambiguity inside aldea's session wins over a window elsewhere", () => {
    const windows = [win("@1", "/work/reservee"), win("@2", "/work/reservee")];
    expect(linkFor("/work/reservee", windows, [win("@9", "/work/reservee")])).toEqual({ reason: "ambiguous" });
  });
});
