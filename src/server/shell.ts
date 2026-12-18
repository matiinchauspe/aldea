import { statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { shellDir, shellName, type ShellDir } from "../model/shell";
import { gitRoot } from "./github";
import type { TerminalHost, TerminalWindow } from "../terminal/host";
import type { Snapshot } from "./workshop";

export interface ShellOptions {
  /** The Yunque workspace root (`ALDEA_WORKSPACE`). */
  workspace?: string;
  gitRoot?(dir: string): Promise<string | undefined>;
  /** A session root it rejects is a rung skipped, so the later rungs still get their turn. */
  skipRoot?(root: string): Promise<boolean>;
}

export type OpenShell =
  | { ok: true; window: TerminalWindow }
  | { ok: false; status: 404; error: string }
  | { ok: false; status: 409; reason: "no-repo" }
  | { ok: false; status: 502; error: string };

function isDir(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

const expand = (path: string) => (path.startsWith("~/") ? join(homedir(), path.slice(2)) : path);

export async function repoDir(snapshot: Snapshot, project: string, options: ShellOptions): Promise<ShellDir | undefined> {
  if (!snapshot.village.workshops.some((w) => w.project === project)) return undefined;
  // A labelled session's `dir` is its label, not a directory: only a path is somewhere to look.
  // A removed one is skipped before git is asked, which would otherwise fail rather than say "no repo".
  const dirs = new Set(
    snapshot.village.apprentices
      .filter((a) => a.place === "workshop" && a.project === project && a.dir?.startsWith("/") && isDir(a.dir))
      .map((a) => a.dir!),
  );
  const path = snapshot.sheet.get(project)?.path;
  return shellDir(project, {
    path: path === undefined ? undefined : expand(path),
    sessionRoots: await Promise.all(
      [...dirs].map(async (dir) => {
        const root = await (options.gitRoot ?? gitRoot)(dir);
        return root !== undefined && (await options.skipRoot?.(root)) ? undefined : root;
      }),
    ),
    workspace: options.workspace,
    isDir,
  });
}

export function createShells(terminals: TerminalHost, options: ShellOptions) {
  const resolve = (snapshot: Snapshot, project: string) => repoDir(snapshot, project, options);

  return {
    resolve,

    /** Resolved again here, never taken from the client, so a shell only ever opens where the village can place it. */
    async open(snapshot: Snapshot, project: string): Promise<OpenShell> {
      try {
        const dir = await resolve(snapshot, project);
        if (dir === undefined) return { ok: false, status: 404, error: "No such workshop" };
        if ("reason" in dir) return { ok: false, status: 409, reason: dir.reason };
        return { ok: true, window: await terminals.open({ name: shellName(project), cwd: dir.cwd, reuse: true }) };
      } catch (error) {
        return { ok: false, status: 502, error: error instanceof Error ? error.message : String(error) };
      }
    },
  };
}
