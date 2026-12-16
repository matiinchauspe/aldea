import type { TerminalHost, TerminalWindow } from "../terminal/host";
import type { Spawn } from "../model/village";

export interface ApprenticeOptions {
  /** The Yunque workspace root: the window opens there so claude loads the harness. */
  workspace?: string;
  /** Tests and previews pass an absolute path to a stub. */
  claude?: string;
}

export type CreateResult =
  | { ok: true; window: TerminalWindow; spawn: Spawn }
  | { ok: false; status: 400 | 502 | 503; error: string };

/** Asked before any press, so the button can say why it is off rather than fail when used. */
export type Readiness = { ready: true } | { ready: false; reason: "workspace" | "tmux" };

/** One word, because `tenaza label` takes whitespace as the end of a value. */
const WORD = /^[\w@.:/+~-]+$/;

/** No ticket text and no instruction to wait or go: the ticket's own HITL/AFK axis decides. */
export function apprenticePrompt(project: string, ticket: string): string {
  return `Your first shell command must be exactly: tenaza label project=${project} ticket=${ticket}. Then read ticket ${ticket} of project ${project} through the harness.`;
}

export function freePrompt(project: string): string {
  return `Your first shell command must be exactly: tenaza label project=${project}. Then wait for instructions: do nothing else until you are told what to do.`;
}

function quote(word: string): string {
  return `'${word.replaceAll("'", `'\\''`)}'`;
}

/** tmux hands the command to a shell, so the prompt is quoted whole. */
export function launchCommand(claude: string, prompt: string): string {
  return `${quote(claude)} ${quote(prompt)}`;
}

export function createApprentices(terminals: TerminalHost, options: ApprenticeOptions) {
  return {
    async readiness(): Promise<Readiness> {
      if (options.workspace === undefined) return { ready: false, reason: "workspace" };
      if (terminals.available && !(await terminals.available())) return { ready: false, reason: "tmux" };
      return { ready: true };
    },

    async create(project: string, ticket: string | undefined, liveIds: string[]): Promise<CreateResult> {
      const { workspace, claude = "claude" } = options;
      if (workspace === undefined) return { ok: false, status: 503, error: "ALDEA_WORKSPACE is not set" };
      if (!WORD.test(project) || (ticket !== undefined && !WORD.test(ticket))) {
        return { ok: false, status: 400, error: "The project and ticket must each be one word, with no spaces or quotes" };
      }
      try {
        const window = await terminals.open({
          name: ticket ?? project,
          cwd: workspace,
          command: launchCommand(claude, ticket === undefined ? freePrompt(project) : apprenticePrompt(project, ticket)),
        });
        return { ok: true, window, spawn: { dir: workspace, project, ...(ticket !== undefined && { ticket }), before: liveIds } };
      } catch (error) {
        return { ok: false, status: 502, error: error instanceof Error ? error.message : String(error) };
      }
    },
  };
}
