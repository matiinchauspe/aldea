import { describe, expect, test } from "bun:test";
import { shellDir, shellName, type ShellFacts } from "./shell";

const dirs = (...existing: string[]) => (path: string) => existing.includes(path);

const facts = (over: Partial<ShellFacts>): ShellFacts => ({ sessionRoots: [], isDir: () => true, ...over });

describe("shellDir", () => {
  test("the sheet's path wins over a live session's repo and the workspace convention", () => {
    const all = facts({ path: "/code/aldea", sessionRoots: ["/work/aldea"], workspace: "/ws", isDir: dirs("/code/aldea", "/work/aldea", "/ws/repos/aldea") });
    expect(shellDir("aldea", all)).toEqual({ cwd: "/code/aldea", from: "path" });
  });

  test("a live session's repo wins over the workspace convention", () => {
    const all = facts({ sessionRoots: ["/work/aldea"], workspace: "/ws", isDir: dirs("/work/aldea", "/ws/repos/aldea") });
    expect(shellDir("aldea", all)).toEqual({ cwd: "/work/aldea", from: "session" });
  });

  test("with nothing above it, the workspace convention answers", () => {
    expect(shellDir("aldea", facts({ workspace: "/ws", isDir: dirs("/ws/repos/aldea") }))).toEqual({ cwd: "/ws/repos/aldea", from: "convention" });
  });

  test("yunque is the workspace itself", () => {
    expect(shellDir("yunque", facts({ workspace: "/ws", isDir: dirs("/ws", "/ws/repos/yunque") }))).toEqual({ cwd: "/ws", from: "convention" });
  });

  test("a rung naming a directory that does not exist does not answer", () => {
    const all = facts({ path: "/gone", sessionRoots: [undefined, "/also-gone", "/work/aldea"], workspace: "/ws", isDir: dirs("/work/aldea", "/ws/repos/aldea") });
    expect(shellDir("aldea", all)).toEqual({ cwd: "/work/aldea", from: "session" });
    expect(shellDir("aldea", facts({ path: "/gone", workspace: "/ws", isDir: dirs() }))).toEqual({ reason: "no-repo" });
  });

  test("nothing answering asks for the sheet's path, never a guess", () => {
    expect(shellDir("aldea", facts({}))).toEqual({ reason: "no-repo" });
  });

  test("a workshop keyed by a directory never joins it under the workspace", () => {
    expect(shellDir("/elsewhere/tool", facts({ workspace: "/ws" }))).toEqual({ reason: "no-repo" });
  });
});

test("a shell's window is named after its workshop", () => {
  expect(shellName("aldea")).toBe("sh:aldea");
});
