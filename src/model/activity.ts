export type Activity = "read" | "git" | "run" | "web" | "edit";

const READING = new Set(["Read", "Grep", "Glob"]);
const WEB = new Set(["WebFetch", "WebSearch"]);
const EDITING = new Set(["Edit", "Write", "NotebookEdit"]);
const GIT_COMMAND = /^(git|gh)(\s|$)/;

export function activityOf(tool: string, command?: string): Activity | undefined {
  if (READING.has(tool)) return "read";
  if (WEB.has(tool)) return "web";
  if (EDITING.has(tool)) return "edit";
  if (tool === "Bash") return GIT_COMMAND.test((command ?? "").trim()) ? "git" : "run";
  return undefined;
}
