/** Tenaza's `GET /events` board payload, as far as aldea reads it. */
export interface BoardSession {
  id: string;
  parentId?: string;
  /** The `project` label, or Tenaza's default of the session's git root path. */
  project: string;
  ticket?: string;
  role?: string;
  endedAt?: string;
  lastEventTs?: string;
}

export interface Board {
  sessions: BoardSession[];
}

export function parseBoard(value: unknown): Board | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const sessions = (value as { sessions?: unknown }).sessions;
  if (!Array.isArray(sessions)) return undefined;
  const kept: BoardSession[] = [];
  for (const raw of sessions) {
    if (typeof raw !== "object" || raw === null) continue;
    const s = raw as Record<string, unknown>;
    if (typeof s.id !== "string" || typeof s.project !== "string") continue;
    kept.push({
      id: s.id,
      project: s.project,
      parentId: typeof s.parentId === "string" ? s.parentId : undefined,
      ticket: typeof s.ticket === "string" ? s.ticket : undefined,
      role: typeof s.role === "string" ? s.role : undefined,
      endedAt: typeof s.endedAt === "string" ? s.endedAt : undefined,
      lastEventTs: typeof s.lastEventTs === "string" ? s.lastEventTs : undefined,
    });
  }
  return { sessions: kept };
}
