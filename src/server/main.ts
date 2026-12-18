import { homedir } from "node:os";
import { join } from "node:path";
import page from "../web/index.html";
import { fileCommitCount, ghCommitCount, ghFraguaLock, ghIssues, ghPullActions, ghPulls } from "./github";
import { startServer } from "./server";
import { startupNotes } from "./startup";
import { createTmuxHost } from "./terminal/tmux";

for (const note of startupNotes(process.env)) console.warn(note);

const port = Number(process.env.ALDEA_PORT ?? 4790);
const tenazaUrl = process.env.TENAZA_URL ?? "http://127.0.0.1:4747";
const home = process.env.ALDEA_HOME ?? join(homedir(), ".aldea");

// Both are injectable so a preview or a test runs on its own tmux server and never touches the human's.
const terminals = createTmuxHost({ session: process.env.ALDEA_TMUX_SESSION, socket: process.env.ALDEA_TMUX_SOCKET });

const { server } = startServer({
  port,
  tenazaUrl,
  page,
  terminals,
  development: process.env.NODE_ENV !== "production",
  world: { home, commitCount: process.env.ALDEA_COMMITS ? fileCommitCount(process.env.ALDEA_COMMITS) : ghCommitCount },
  apprentice: { workspace: process.env.ALDEA_WORKSPACE, claude: process.env.ALDEA_CLAUDE },
  shell: { workspace: process.env.ALDEA_WORKSPACE },
  workshop: { workspace: process.env.ALDEA_WORKSPACE, linearKey: process.env.LINEAR_API_KEY, listPulls: ghPulls, listIssues: ghIssues, lockChecker: ghFraguaLock, pullActions: ghPullActions },
});
console.log(`Age of Agents on http://${server.hostname}:${server.port}, reading Tenaza at ${tenazaUrl} and the sheet in ${home}`);
