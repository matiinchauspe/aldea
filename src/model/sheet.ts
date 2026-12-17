/** One table of the workshop sheet, `~/.aldea/talleres.toml`. */
export interface SheetEntry {
  /** A Linear team key: a team cannot be deduced, so Linear is read only when declared. */
  linear?: string;
  /** The `.yun/artifacts` folder, when it is not named after the project. */
  artifacts?: string;
  /** Without it the building stays a Cabin. */
  repo?: string;
  building?: string;
  color?: string;
  /** Where the repo is checked out, as written: `~/` is the caller's to expand. */
  path?: string;
  /** `barrio = "herreria"`: the project stands inside The Forge. */
  forge: boolean;
}

/** Keyed by the table name, which is the Tenaza project label. */
export type Sheet = Map<string, SheetEntry>;

export interface SheetError {
  /** 1-based; absent when the file could not be read at all. */
  line?: number;
  message: string;
}

export type SheetResult = { ok: true; sheet: Sheet } | { ok: false; error: SheetError };

const KEYS = ["linear", "artifacts", "tickets", "repo", "path", "edificio", "color", "barrio"] as const;

const TEAM = /^[A-Za-z0-9_-]+$/;
const FOLDER = /^\S.*$/;
const TICKETS = /^(linear:[A-Za-z0-9_-]+|artifacts:\S.*)$/;
const REPO = /^[\w.-]+\/[\w.-]+$/;
const PATH = /^(\/|~\/)\S/;
const COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;

/**
 * Bun reports a line that does not match where the fault is, so the bad line is found by
 * parsing growing prefixes: the first prefix that stops parsing ends on the offending line.
 */
function firstBadLine(text: string): number | undefined {
  const lines = text.split("\n");
  for (let n = 1; n <= lines.length; n++) {
    try {
      Bun.TOML.parse(lines.slice(0, n).join("\n"));
    } catch {
      return n;
    }
  }
  return undefined;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function lineOf(lines: string[], table: string, key?: string): number | undefined {
  const name = escapeRegExp(table);
  const header = new RegExp(`^\\s*\\[\\s*("${name}"|${name})\\s*\\]`);
  const start = lines.findIndex((line) => header.test(line));
  if (key === undefined) return start === -1 ? undefined : start + 1;
  const own = new RegExp(`^\\s*"?${escapeRegExp(key)}"?\\s*=`);
  for (let i = start + 1; i < lines.length; i++) {
    if (/^\s*\[/.test(lines[i]!)) break;
    if (own.test(lines[i]!)) return i + 1;
  }
  return start === -1 ? undefined : start + 1;
}

export function parseSheet(text: string): SheetResult {
  let data: unknown;
  try {
    data = Bun.TOML.parse(text);
  } catch (error) {
    const message = (error instanceof Error ? error.message : String(error)).replace(/^TOML Parse error:\s*/, "");
    return { ok: false, error: { line: firstBadLine(text), message: message.trim() } };
  }

  const lines = text.split("\n");
  const fail = (line: number | undefined, message: string): SheetResult => ({ ok: false, error: { line, message } });
  const sheet: Sheet = new Map();

  for (const [project, table] of Object.entries(data as Record<string, unknown>)) {
    if (typeof table !== "object" || table === null || Array.isArray(table)) {
      return fail(lineOf(lines, project) ?? lineOf(lines, "", project), `"${project}" is not a table; write [${project}] first`);
    }
    const values = table as Record<string, unknown>;
    const entry: SheetEntry = { forge: false };

    for (const [key, value] of Object.entries(values)) {
      const at = lineOf(lines, project, key);
      if (!(KEYS as readonly string[]).includes(key)) {
        return fail(at, `[${project}] has an unknown key "${key}" (known: ${KEYS.join(", ")})`);
      }
      if (typeof value !== "string") return fail(at, `[${project}] ${key} must be a string`);
      if (key === "tickets" || key === "linear" || key === "artifacts") {
        let source: "linear" | "artifacts";
        let named: string;
        if (key === "tickets") {
          if (!TICKETS.test(value)) return fail(at, `[${project}] tickets must be "linear:<TEAM>" or "artifacts:<folder>"`);
          source = value.startsWith("linear:") ? "linear" : "artifacts";
          named = value.slice(source.length + 1);
        } else {
          if (!(key === "linear" ? TEAM : FOLDER).test(value)) {
            return fail(at, key === "linear" ? `[${project}] linear must be a team key like "RES"` : `[${project}] artifacts must name a folder`);
          }
          source = key;
          named = value;
        }
        if (entry[source] !== undefined) return fail(at, `[${project}] declares its ${source} source twice`);
        entry[source] = named;
      } else if (key === "repo") {
        if (!REPO.test(value)) return fail(at, `[${project}] repo must look like "owner/name"`);
        entry.repo = value;
      } else if (key === "path") {
        if (!PATH.test(value)) return fail(at, `[${project}] path must be absolute, like "/code/app" or "~/code/app"`);
        entry.path = value;
      } else if (key === "color") {
        if (!COLOR.test(value)) return fail(at, `[${project}] color must be a hex colour like "#3a7bd5"`);
        entry.color = value;
      } else if (key === "edificio") {
        if (value.trim() === "") return fail(at, `[${project}] edificio must not be empty`);
        entry.building = value;
      } else if (key === "barrio") {
        if (value !== "herreria") return fail(at, `[${project}] barrio must be "herreria"`);
        entry.forge = true;
      }
    }
    sheet.set(project, entry);
  }
  return { ok: true, sheet };
}
