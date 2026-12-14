import type { Board } from "./board";

/** Shaped like a real `GET /events` frame: an unlabelled session reports its git root as `project`. */
export const board: Board = {
  sessions: [
    { id: "s-yunque-1", project: "yunque", ticket: "01", role: "sesión" },
    { id: "s-yunque-2", project: "yunque", role: "sesión" },
    { id: "s-sub", project: "yunque", role: "subagente", parentId: "s-yunque-1" },
    { id: "s-path", project: "/Users/someone/work/reservee", ticket: "RES-12", role: "sesión" },
    { id: "s-done", project: "fragua", ticket: "07", role: "sesión", endedAt: "2026-12-14T10:00:00.000Z" },
    { id: "s-tenaza", project: "tenaza", role: "sesión" },
  ],
};
