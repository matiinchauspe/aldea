import { join, relative } from "node:path";
import { projectName } from "./village";

const PREFIX = "sh:";

export const shellName = (project: string) => `${PREFIX}${project}`;

export const isShell = (windowName: string) => windowName.startsWith(PREFIX);

export interface ShellFacts {
  /** The sheet's `path`, already expanded. */
  path?: string;
  /** The git root of each live session of the workshop that reports a directory; undefined where git found none. */
  sessionRoots: (string | undefined)[];
  workspace?: string;
  isDir(path: string): boolean;
}

export type ShellDir = { cwd: string; from: "path" | "session" | "convention" } | { reason: "no-repo" };

/**
 * The `repos/` rung is a bridge until Yunque is installed globally and agents run inside their own
 * repos, so that layout is named here and nowhere else.
 */
export function shellDir(project: string, facts: ShellFacts): ShellDir {
  const convention =
    facts.workspace === undefined || project.includes("/")
      ? undefined
      : project === "yunque"
        ? facts.workspace
        : join(facts.workspace, "repos", project);
  const rungs = [
    { dir: facts.path, from: "path" as const },
    ...facts.sessionRoots.map((dir) => ({ dir, from: "session" as const })),
    { dir: convention, from: "convention" as const },
  ];
  const rung = rungs.find((r): r is { dir: string; from: typeof r.from } => r.dir !== undefined && facts.isDir(r.dir));
  return rung === undefined ? { reason: "no-repo" } : { cwd: rung.dir, from: rung.from };
}

/** The workspace's own work files under the harness folder "yunque", not under its root path. */
export function harnessFolder(root: string, workspaces: readonly string[]): string {
  for (const workspace of workspaces) {
    if (root === workspace) return "yunque";
    const under = relative(join(workspace, ".worktrees"), root).split("/")[0];
    if (under && under !== "..") return under;
  }
  return projectName(root);
}
