import { describe, expect, test } from "bun:test";
import { parseBoard } from "./board";

describe("parseBoard", () => {
  test("a session in tmux keeps its pane and socket", () => {
    const tmux = { pane: "%11", socket: "/private/tmp/tmux-501/default" };
    expect(parseBoard({ sessions: [{ id: "a", project: "/w", tmux }] })?.sessions[0]?.tmux).toEqual(tmux);
  });

  test("a session outside tmux is kept, with no pane", () => {
    const [session] = parseBoard({ sessions: [{ id: "a", project: "/w" }] })!.sessions;
    expect(session).toMatchObject({ id: "a", project: "/w" });
    expect(session?.tmux).toBeUndefined();
  });

  test("a pane without its socket is no pane, since its id means nothing on its own", () => {
    const [session] = parseBoard({ sessions: [{ id: "a", project: "/w", tmux: { pane: "%11" } }] })!.sessions;
    expect(session).toMatchObject({ id: "a" });
    expect(session?.tmux).toBeUndefined();
  });
});
