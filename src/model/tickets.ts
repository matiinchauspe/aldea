import type { BoardSession } from "./board";
import type { NextTicket } from "./notebook";

export type TicketSource = "artifacts" | "linear" | "github";

export interface Ticket {
  id: string;
  title: string;
  status: string;
  url?: string;
  /** Undefined where the source does not say, which reads as HITL. */
  afk?: boolean;
  source: TicketSource;
  /** Id of the live session holding this ticket, so the row opens it instead of delegating a second agent. */
  agent?: string;
}

/** The union of a workshop's sources: one that fails keeps its reason here while the others still list. */
export interface TicketList {
  items: Ticket[];
  unavailable: { source: TicketSource; reason: string }[];
}

/** Undefined when failing sources left nothing to count, so a down tracker never reads as zero tickets. */
export function ticketCount({ items, unavailable }: TicketList): number | undefined {
  return items.length > 0 || unavailable.length === 0 ? items.length : undefined;
}

/**
 * GitHub issue numbers, and Linear ids of a shared team, repeat across workshops, so the label holds a
 * ticket only beside its own project. A subagent can carry its run's labels, and the run is the one whose
 * window the row opens.
 */
export function markAgents(list: TicketList, sessions: readonly BoardSession[], project: string): TicketList {
  const live = sessions.filter((s) => s.endedAt === undefined && s.project === project);
  const agentOf = (id: string) => {
    const holders = live.filter((s) => s.ticket === id);
    return (holders.find((s) => s.parentId === undefined) ?? holders[0])?.id;
  };
  return {
    ...list,
    items: list.items.map((ticket) => {
      const agent = agentOf(ticket.id);
      return agent === undefined ? ticket : { ...ticket, agent };
    }),
  };
}

export type Namespace = "decision" | "implementation";

export interface ArtifactFile {
  feature: string;
  /** The folder decides the namespace: decisions live under `decisions/`, implementation tickets in the feature root. */
  kind: Namespace | "map";
  file: string;
  text: string;
}

export interface FileTicket {
  feature: string;
  namespace: Namespace;
  number: string;
  title: string;
  status: string;
  blockedBy: string[];
  afk: boolean;
}

const TERMINAL = new Set(["resolved", "out-of-scope"]);

function field(text: string, name: string): string | undefined {
  return text.match(new RegExp(`^\\**${name}:?\\**:?\\s*(.*)$`, "im"))?.[1]?.trim();
}

export function parseFileTicket(file: ArtifactFile): FileTicket | undefined {
  if (file.kind === "map") return undefined;
  const name = file.file.split("/").at(-1)!;
  const number = name.match(/^(\d+)-/)?.[1];
  if (number === undefined) return undefined;
  const status = field(file.text, "Status")
    ?.toLowerCase()
    .match(/^[\w-]+/)?.[0];
  if (status === undefined) return undefined;
  const heading = file.text.split("\n").find((line) => line.startsWith("# "));
  const title = heading ? heading.replace(/^#\s+\d+\s*[—–-]\s*/, "").trim() : name.replace(/\.md$/, "");
  const blocked = field(file.text, "Blocked by") ?? "";
  const blockedBy = /^none/i.test(blocked) ? [] : (blocked.match(/\b\d+\b/g) ?? []);
  return { feature: file.feature, namespace: file.kind, number, title, status, blockedBy, afk: isAfk(file.kind, field(file.text, "Type")) };
}

function isAfk(namespace: Namespace, type: string | undefined): boolean {
  if (namespace === "implementation") return true;
  return type !== undefined && (/^research\b/i.test(type) || /\(AFK\)/i.test(type));
}

export function parseArtifacts(files: ArtifactFile[]): { tickets: FileTicket[]; charted: Set<string> } {
  const charted = new Set(files.filter((f) => f.kind === "map").map((f) => f.feature));
  const tickets = files.flatMap((f) => parseFileTicket(f) ?? []);
  return { tickets, charted };
}

export function openTickets(tickets: FileTicket[]): Ticket[] {
  return tickets
    .filter((t) => t.status === "open")
    .sort(
      (a, b) =>
        a.feature.localeCompare(b.feature) ||
        a.namespace.localeCompare(b.namespace) ||
        a.number.localeCompare(b.number),
    )
    .map((t) => ({
      id: `${t.feature}/${t.namespace === "decision" ? "D" : ""}${t.number}`,
      title: t.title,
      status: t.status,
      afk: t.afk,
      source: "artifacts" as const,
    }));
}

/**
 * Only decisions: the walk a map drives is over decisions, and an implementation ticket carries
 * edges of its own kind.
 */
export function nextTakeable(tickets: FileTicket[], charted: ReadonlySet<string>): NextTicket | undefined {
  const sorted = [...tickets].sort((a, b) => a.feature.localeCompare(b.feature) || a.number.localeCompare(b.number));
  for (const ticket of sorted) {
    if (ticket.namespace !== "decision" || ticket.status !== "open" || !charted.has(ticket.feature)) continue;
    const blocked = ticket.blockedBy.some((n) => {
      const blocker = tickets.find((t) => t.feature === ticket.feature && t.namespace === "decision" && t.number === n);
      return blocker === undefined || !TERMINAL.has(blocker.status);
    });
    if (!blocked) return { feature: ticket.feature, number: ticket.number, title: ticket.title };
  }
  return undefined;
}
