import { describe, expect, test } from "bun:test";
import { harnessFolder, shellDir, shellName, type ShellFacts } from "./shell";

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

describe("harnessFolder", () => {
  test("the workspace root files its work under yunque, as shellDir maps it", () => {
    expect(harnessFolder("/ws", ["/ws"])).toBe("yunque");
  });

  test("a worktree of a repo files under the repo, however deep its task slug nests", () => {
    expect(harnessFolder("/ws/.worktrees/aldea/aw/aldea-v6/18-082885", ["/ws"])).toBe("aldea");
    expect(harnessFolder("/ws/.worktrees/aldea/fix-x", ["/ws"])).toBe("aldea");
  });

  test("a clone or any other folder files under its own name", () => {
    expect(harnessFolder("/ws/repos/estudio", ["/ws"])).toBe("estudio");
    expect(harnessFolder("/home/me/orca/workspaces/agentic-workspace/estudio-legal", ["/ws"])).toBe("estudio-legal");
  });

  test("the workspace is matched under any of its spellings", () => {
    expect(harnessFolder("/private/ws/.worktrees/aldea/t", ["/ws", "/private/ws"])).toBe("aldea");
    expect(harnessFolder("/private/ws", ["/ws", "/private/ws"])).toBe("yunque");
  });

  test("without a workspace there is nothing to map, so the folder name stands", () => {
    expect(harnessFolder("/ws", [])).toBe("ws");
  });
});
