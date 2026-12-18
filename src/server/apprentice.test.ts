import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { issueId } from "../model/issues";
import { apprenticePrompt, createApprentices, freePrompt, launchCommand, resumePrompt } from "./apprentice";
import { createTmuxHost } from "./terminal/tmux";

setDefaultTimeout(20_000);

const at = (project: string) => ({ project, folder: project });

const never = { windows: async () => [], elsewhere: async () => [], open: async () => Promise.reject(new Error("opened")), attach: async () => Promise.reject(new Error("no")) };

// Its own tmux server and a stub in place of claude: no real session starts and the human's tmux is untouched.
const socket = `aldea-apprentice-${process.pid}`;
const dir = realpathSync(mkdtempSync(join(tmpdir(), "aldea-apprentice-")));
afterAll(() => {
  Bun.spawnSync(["tmux", "-L", socket, "kill-server"]);
  rmSync(dir, { recursive: true, force: true });
});

describe("the prompt", () => {
  test("asks for the label first, then the ticket, and carries no ticket text or go/wait instruction", () => {
    const prompt = apprenticePrompt(at("yunque"), "aldea-v1/10");
    expect(prompt.startsWith("Your first shell command must be exactly: tenaza label project=yunque ticket=aldea-v1/10.")).toBe(true);
    expect(prompt).toContain("read ticket aldea-v1/10 of project yunque through the harness");
    expect(prompt).not.toMatch(/\b(wait|go ahead|proceed|confirm)\b/i);
  });
});

describe("a path-named workshop", () => {
  const path = "/Users/me/code/estudio";
  const where = { project: path, folder: "estudio" };
  const prompts = {
    delegate: apprenticePrompt(where, "v1/03"),
    train: freePrompt(where),
    resume: resumePrompt(where, "handoff-estudio-x.md"),
  };

  test("keeps the path as the label, the one the workshop recognises", () => {
    expect(prompts.delegate).toStartWith(`Your first shell command must be exactly: tenaza label project=${path} ticket=v1/03.`);
    expect(prompts.train).toStartWith(`Your first shell command must be exactly: tenaza label project=${path}.`);
    expect(prompts.resume).toStartWith(`Your first shell command must be exactly: tenaza label project=${path}.`);
  });

  test("names the artifacts folder the harness reads, and the path nowhere past the label", () => {
    for (const prompt of Object.values(prompts)) {
      expect(prompt).toContain("In the harness this is project estudio, whose artifacts are in .yun/artifacts/estudio/.");
      expect(prompt.split(path)).toHaveLength(2);
    }
    expect(prompts.delegate).toContain("read ticket v1/03 of project estudio through the harness");
  });
});

describe("a free agent's prompt", () => {
  test("labels the project alone and waits for instructions", () => {
    const prompt = freePrompt(at("yunque"));
    expect(prompt.startsWith("Your first shell command must be exactly: tenaza label project=yunque.")).toBe(true);
    expect(prompt).not.toContain("ticket=");
    expect(prompt).toMatch(/wait/i);
  });
});

describe("a resume prompt", () => {
  test("labels the project alone, names the baton file, and has the agent check it against git, report and wait", () => {
    const prompt = resumePrompt(at("yunque"), "handoff-yunque-x.md");
    expect(prompt.startsWith("Your first shell command must be exactly: tenaza label project=yunque.")).toBe(true);
    expect(prompt).not.toContain("ticket=");
    expect(prompt).toContain(".yun/handoffs/handoff-yunque-x.md");
    expect(prompt).toMatch(/against git/);
    expect(prompt).toMatch(/report/i);
    expect(prompt).toMatch(/wait for instructions/);
  });
});

describe("resuming a baton", () => {
  function withBaton() {
    const workspace = join(dir, `resume-${Math.random().toString(36).slice(2)}`);
    mkdirSync(join(workspace, ".yun", "handoffs"), { recursive: true });
    writeFileSync(join(workspace, ".yun", "handoffs", "handoff-yunque-x.md"), "# Handoff\n");
    writeFileSync(join(workspace, ".yun", "secret.md"), "not a baton\n");
    const opened: { name: string; cwd: string; command: string }[] = [];
    const host = { ...never, open: async (w: { name: string; cwd: string; command: string }) => (opened.push(w), { id: "@4", name: w.name, command: "claude", path: w.cwd }) };
    return { apprentices: createApprentices(host, { workspace, claude: "/c" }), opened, workspace };
  }

  test("opens a window at the workspace root with the resume prompt, and its spawn carries no ticket", async () => {
    const { apprentices, opened, workspace } = withBaton();
    const result = await apprentices.resume(at("yunque"), "handoff-yunque-x.md", ["old"]);
    expect(result).toMatchObject({ ok: true, spawn: { dir: workspace, project: "yunque", before: ["old"] } });
    expect(result.ok && "ticket" in result.spawn).toBe(false);
    expect(opened).toEqual([{ name: "yunque", cwd: workspace, command: launchCommand("/c", resumePrompt(at("yunque"), "handoff-yunque-x.md")) }]);
  });

  test("refuses a file outside the real listing of .yun/handoffs before anything opens", async () => {
    const { apprentices, opened } = withBaton();
    for (const file of ["handoff-missing.md", "../secret.md", "../../etc/passwd", "secret.md", "handoff-yunque-x.md; rm -rf ~", ""]) {
      expect(await apprentices.resume(at("yunque"), file, [])).toMatchObject({ ok: false, status: 404 });
    }
    expect(opened).toEqual([]);
  });

  test("refuses an unsafe project word and a missing workspace", async () => {
    const { apprentices } = withBaton();
    expect(await apprentices.resume(at("a b"), "handoff-yunque-x.md", [])).toMatchObject({ ok: false, status: 400 });
    expect(await createApprentices(never, {}).resume(at("yunque"), "handoff-yunque-x.md", [])).toMatchObject({ ok: false, status: 503 });
  });
});

describe("the launched command", () => {
  test("opens a tmux window at the workspace running the stub with the prompt as its one argument", async () => {
    const out = join(dir, "record");
    const stub = join(dir, "claude-stub");
    writeFileSync(stub, `#!/bin/sh\n{ pwd; printf '%s\\n' "$#"; printf '%s' "$1"; } > '${out}'\nsleep 30\n`);
    chmodSync(stub, 0o755);
    const workspace = join(dir, "workspace");
    Bun.spawnSync(["mkdir", workspace]);

    const host = createTmuxHost({ session: "aldea", socket });
    const result = await createApprentices(host, { workspace, claude: stub }).create(at("yunque"), "aldea-v1/10", ["old"]);
    expect(result).toMatchObject({ ok: true, spawn: { dir: workspace, project: "yunque", ticket: "aldea-v1/10", before: ["old"] } });

    for (let i = 0; i < 100 && !Bun.file(out).size; i++) await Bun.sleep(50);
    const [cwd, argc, ...prompt] = readFileSync(out, "utf8").split("\n");
    expect(cwd).toBe(workspace);
    expect(argc).toBe("1");
    expect(prompt.join("\n")).toBe(apprenticePrompt(at("yunque"), "aldea-v1/10"));
    expect(await host.windows()).toHaveLength(1);
  });

  test("a free agent's window is named for its project and its spawn carries no ticket", async () => {
    const opened: { name: string; command: string }[] = [];
    const host = { ...never, open: async (w: { name: string; cwd: string; command: string }) => (opened.push(w), { id: "@3", name: w.name, command: "claude", path: w.cwd }) };
    const result = await createApprentices(host, { workspace: "/w", claude: "/c" }).create(at("yunque"), undefined, ["old"]);
    expect(result).toMatchObject({ ok: true, spawn: { dir: "/w", project: "yunque", before: ["old"] } });
    expect(result.ok && "ticket" in result.spawn).toBe(false);
    expect(opened).toEqual([{ name: "yunque", cwd: "/w", command: launchCommand("/c", freePrompt(at("yunque"))) } as never]);
  });

  test("quotes a path with a single quote so the shell sees one word", () => {
    expect(launchCommand("/a b/it's", "p q")).toBe(`'/a b/it'\\''s' 'p q'`);
  });
});

describe("refusals", () => {

  test("without a workspace there is nowhere to open the window", async () => {
    expect(await createApprentices(never, {}).create(at("p"), "t", [])).toMatchObject({ ok: false, status: 503 });
  });

  test("a value with a space or quote would split the label, so it is refused before anything opens", async () => {
    const apprentices = createApprentices(never, { workspace: "/w" });
    for (const [project, ticket] of [["a b", "t"], ["p", "it's"], ["p", ""]] as const) {
      expect(await apprentices.create(at(project), ticket, [])).toMatchObject({ ok: false, status: 400 });
    }
  });

  test("a GitHub issue's id passes the one-word check, and a bare #42 does not", async () => {
    const opened: string[] = [];
    const host = { ...never, open: async ({ name }: { name: string }) => (opened.push(name), { id: "@1", name, command: "", path: "/w" }) };
    const apprentices = createApprentices(host, { workspace: "/w" });
    expect(await apprentices.create(at("aldea"), issueId(42), [])).toMatchObject({ ok: true, spawn: { ticket: "GH-42" } });
    expect(opened).toEqual(["GH-42"]);
    expect(await apprentices.create(at("aldea"), "#42", [])).toMatchObject({ ok: false, status: 400 });
  });

  test("a host that cannot open the window is reported as a bad gateway", async () => {
    expect(await createApprentices(never, { workspace: "/w" }).create(at("p"), "t", [])).toMatchObject({ ok: false, status: 502 });
  });
});

describe("readiness", () => {
  test("says why it cannot train: no workspace first, then no tmux", async () => {
    expect(await createApprentices(never, {}).readiness()).toEqual({ ready: false, reason: "workspace" });
    expect(await createApprentices({ ...never, available: async () => false }, { workspace: "/w" }).readiness()).toEqual({ ready: false, reason: "tmux" });
    expect(await createApprentices({ ...never, available: async () => true }, { workspace: "/w" }).readiness()).toEqual({ ready: true });
    expect(await createApprentices(never, { workspace: "/w" }).readiness()).toEqual({ ready: true });
  });
});
