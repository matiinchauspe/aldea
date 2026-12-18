export interface TmuxPane {
  pane: string;
  /** The server's socket path: pane ids are only unique within one server. */
  socket: string;
}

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
  contextTokens?: number;
  startedAt?: string;
  turnWait?: { since: string };
  nativeWait?: { since: string };
  /** Set by any tool's `PostToolUse`, so it sees Read and Edit, which `lastSignal` never does. */
  lastTool?: { name: string; ts: string };
  /** The last shell or MCP action: the only place a Bash command is visible. */
  lastSignal?: { kind: "shell" | "mcp"; tool: string; command?: string };
  /** A subagent's is its parent's; a session outside tmux has none. */
  tmux?: TmuxPane;
}

/** The board carries no state, so these two numbers are what turn its timestamps into one. */
export interface Policy {
  stallMinutes: number;
  contextThresholdTokens: number;
}

export interface Board {
  sessions: BoardSession[];
  policy?: Policy;
}

function wait(value: unknown): { since: string } | undefined {
  const since = (value as { since?: unknown } | null | undefined)?.since;
  return typeof since === "string" ? { since } : undefined;
}

function parsePolicy(value: unknown): Policy | undefined {
  const { stallMinutes, contextThresholdTokens } = (value ?? {}) as Record<string, unknown>;
  if (typeof stallMinutes !== "number" || typeof contextThresholdTokens !== "number") return undefined;
  return { stallMinutes, contextThresholdTokens };
}

function parseLastTool(value: unknown): BoardSession["lastTool"] {
  const { name, ts } = (value ?? {}) as Record<string, unknown>;
  return typeof name === "string" && typeof ts === "string" ? { name, ts } : undefined;
}

function parseLastSignal(value: unknown): BoardSession["lastSignal"] {
  const { kind, tool, command } = (value ?? {}) as Record<string, unknown>;
  if ((kind !== "shell" && kind !== "mcp") || typeof tool !== "string") return undefined;
  return { kind, tool, command: typeof command === "string" ? command : undefined };
}

function parseTmux(value: unknown): TmuxPane | undefined {
  const { pane, socket } = (value ?? {}) as Record<string, unknown>;
  return typeof pane === "string" && typeof socket === "string" ? { pane, socket } : undefined;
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
      contextTokens: typeof s.contextTokens === "number" ? s.contextTokens : undefined,
      startedAt: typeof s.startedAt === "string" ? s.startedAt : undefined,
      turnWait: wait(s.turnWait),
      nativeWait: wait(s.nativeWait),
      lastTool: parseLastTool(s.lastTool),
      lastSignal: parseLastSignal(s.lastSignal),
      tmux: parseTmux(s.tmux),
    });
  }
  return { sessions: kept, policy: parsePolicy((value as { policy?: unknown }).policy) };
}
