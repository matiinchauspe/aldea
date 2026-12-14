import { homedir } from "node:os";
import { join } from "node:path";
import page from "../web/index.html";
import { ghCommitCount } from "./github";
import { startServer } from "./server";

const port = Number(process.env.ALDEA_PORT ?? 4790);
const tenazaUrl = process.env.TENAZA_URL ?? "http://127.0.0.1:4747";
const home = process.env.ALDEA_HOME ?? join(homedir(), ".aldea");

const { server } = startServer({
  port,
  tenazaUrl,
  page,
  development: process.env.NODE_ENV !== "production",
  world: { home, commitCount: ghCommitCount },
});
console.log(`aldea on http://${server.hostname}:${server.port}, reading Tenaza at ${tenazaUrl} and the sheet in ${home}`);
