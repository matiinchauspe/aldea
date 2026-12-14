import page from "../web/index.html";
import { startServer } from "./server";

const port = Number(process.env.ALDEA_PORT ?? 4790);
const tenazaUrl = process.env.TENAZA_URL ?? "http://127.0.0.1:4747";

const { server } = startServer({ port, tenazaUrl, page, development: process.env.NODE_ENV !== "production" });
console.log(`aldea on http://${server.hostname}:${server.port}, reading Tenaza at ${tenazaUrl}`);
