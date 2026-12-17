import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

const BATON_FILE = /^handoff-[\w.-]+\.md$/;

export function handoffsDir(workspace: string): string {
  return join(workspace, ".yun", "handoffs");
}

/** A baton is named from this listing, never by joining a caller's string into a path. */
export function batonFiles(workspace: string): string[] {
  const dir = handoffsDir(workspace);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((file) => BATON_FILE.test(file));
}
