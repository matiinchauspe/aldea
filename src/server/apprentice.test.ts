import { afterAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apprenticePrompt, createApprentices, launchCommand } from "./apprentice";
import { createTmuxHost } from "./terminal/tmux";

setDefaultTimeout(20_000);

// Its own tmux server and a stub in place of claude: no real session starts and the human's tmux is untouched.
const socket = `aldea-apprentice-${process.pid}`;
const dir = realpathSync(mkdtempSync(join(tmpdir(), "aldea-apprentice-")));
afterAll(() => {
  Bun.spawnSync(["tmux", "-L", socket, "kill-server"]);
  rmSync(dir, { recursive: true, force: true });
});

describe("the prompt", () => {
  test("asks for the label first, then the ticket, and carries no ticket text or go/wait instruction", () => {
    const prompt = apprenticePrompt("yunque", "aldea-v1/10");
    expect(prompt.startsWith("Your first shell command must be exactly: tenaza label project=yunque ticket=aldea-v1/10.")).toBe(true);
    expect(prompt).toContain("read ticket aldea-v1/10 of project yunque through the harness");
    expect(prompt).not.toMatch(/\b(wait|go ahead|proceed|confirm)\b/i);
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
    const result = await createApprentices(host, { workspace, claude: stub }).create("yunque", "aldea-v1/10", ["old"]);
    expect(result).toMatchObject({ ok: true, spawn: { dir: workspace, project: "yunque", ticket: "aldea-v1/10", before: ["old"] } });

    for (let i = 0; i < 100 && !Bun.file(out).size; i++) await Bun.sleep(50);
    const [cwd, argc, ...prompt] = readFileSync(out, "utf8").split("\n");
    expect(cwd).toBe(workspace);
    expect(argc).toBe("1");
    expect(prompt.join("\n")).toBe(apprenticePrompt("yunque", "aldea-v1/10"));
    expect(await host.windows()).toHaveLength(1);
  });

  test("quotes a path with a single quote so the shell sees one word", () => {
    expect(launchCommand("/a b/it's", "p q")).toBe(`'/a b/it'\\''s' 'p q'`);
  });
});

describe("refusals", () => {
  const never = { windows: async () => [], elsewhere: async () => [], open: async () => Promise.reject(new Error("opened")), attach: async () => Promise.reject(new Error("no")) };

  test("without a workspace there is nowhere to open the window", async () => {
    expect(await createApprentices(never, {}).create("p", "t", [])).toMatchObject({ ok: false, status: 503 });
  });

  test("a value with a space or quote would split the label, so it is refused before anything opens", async () => {
    const apprentices = createApprentices(never, { workspace: "/w" });
    for (const [project, ticket] of [["a b", "t"], ["p", "it's"], ["p", ""]] as const) {
      expect(await apprentices.create(project, ticket, [])).toMatchObject({ ok: false, status: 400 });
    }
  });

  test("a host that cannot open the window is reported as a bad gateway", async () => {
    expect(await createApprentices(never, { workspace: "/w" }).create("p", "t", [])).toMatchObject({ ok: false, status: 502 });
  });
});
