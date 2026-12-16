import type { Board } from "./board";
import type { Sheet } from "./sheet";
import { sheetKey } from "./village";

export interface Baton {
  file: string;
  title: string;
  firstStep?: string;
  project?: string;
  mtimeMs: number;
}

export interface Effort {
  file: string;
  title: string;
  firstStep?: string;
  mtimeMs: number;
}

export interface NextTicket {
  feature: string;
  number: string;
  title: string;
}

export interface LastActivity {
  ts: string;
  ticket?: string;
}

export interface Notebook {
  efforts: Effort[];
  next?: NextTicket;
  lastActivity?: LastActivity;
}

const PREFIX = /^handoff-/;
const ORDER_HEADING = /^#{1,6}\s.*(marching order|live delta|orden de marcha)/i;
const STEP_LENGTH = 220;

/** Handoffs are written by agents under a loose template, so every part but the file name is optional. */
export function parseBaton(file: string, text: string, mtimeMs: number): Baton {
  const lines = text.split("\n");
  const heading = lines.find((line) => /^#\s+\S/.test(line));
  const slug = file.replace(PREFIX, "").replace(/\.md$/, "");
  const title = heading
    ? heading
        .replace(/^#\s+/, "")
        .replace(/^handoff\s*[:—–-]\s*/i, "")
        .trim()
    : slug;
  const header = lines
    .slice(0, 15)
    .join("\n")
    .match(/^\**Project:?\**:?\s*`?([\w.\-/]+)/im);
  return {
    file,
    title: title || slug,
    firstStep: firstStep(lines),
    project: header?.[1]?.replace(/[.,;]+$/, ""),
    mtimeMs,
  };
}

function firstStep(lines: string[]): string | undefined {
  const start = lines.findIndex((line) => ORDER_HEADING.test(line));
  if (start === -1) return undefined;
  for (const line of lines.slice(start + 1)) {
    if (/^#/.test(line)) return undefined;
    const item = line.match(/^\s*(?:[-*]\s+|\d+[.)]\s+|\*\*\d+[.)])/);
    if (!item) continue;
    const plain = line
      .replace(/\*\*|`/g, "")
      .replace(/^\s*(?:[-*]\s+|\d+[.)]\s*)/, "")
      .trim();
    return plain.length > STEP_LENGTH ? `${plain.slice(0, STEP_LENGTH - 1)}…` : plain;
  }
  return undefined;
}

export interface Routed {
  byProject: Map<string, Baton[]>;
  outskirts: Baton[];
}

/**
 * A `Project:` header is the baton's own word, so one naming an unknown project goes to the Outskirts rather than
 * falling back to its file name. Without a header the longest workshop name that prefixes the file name wins:
 * `handoff-fragua-web-*` belongs to fragua-web, not fragua.
 */
export function routeBatons(batons: Baton[], workshops: { project: string; name: string }[]): Routed {
  const byProject = new Map<string, Baton[]>();
  const outskirts: Baton[] = [];
  const names = workshops.flatMap((w) =>
    [w.project, w.name].map((n) => ({ key: n.toLowerCase(), project: w.project })),
  );

  for (const baton of [...batons].sort((a, b) => b.mtimeMs - a.mtimeMs)) {
    let owner: string | undefined;
    if (baton.project !== undefined) {
      owner = names.find((n) => n.key === baton.project!.toLowerCase())?.project;
    } else {
      const slug = baton.file.replace(PREFIX, "").replace(/\.md$/, "").toLowerCase();
      const matches = names.filter((n) => slug === n.key || slug.startsWith(`${n.key}-`));
      owner = matches.sort((a, b) => b.key.length - a.key.length)[0]?.project;
    }
    if (owner === undefined) outskirts.push(baton);
    else byProject.set(owner, [...(byProject.get(owner) ?? []), baton]);
  }
  return { byProject, outskirts };
}

export function toEffort(baton: Baton): Effort {
  return { file: baton.file, title: baton.title, firstStep: baton.firstStep, mtimeMs: baton.mtimeMs };
}

/** Ended sessions count: "where I left it" is often a session that just finished. */
export function lastActivity(board: Board, sheet: Sheet, project: string): LastActivity | undefined {
  let latest: LastActivity | undefined;
  for (const session of board.sessions) {
    const owns = (sheetKey(session.project, sheet) ?? session.project) === project;
    if (!owns || session.lastEventTs === undefined) continue;
    if (latest === undefined || session.lastEventTs > latest.ts)
      latest = { ts: session.lastEventTs, ticket: session.ticket };
  }
  return latest;
}
