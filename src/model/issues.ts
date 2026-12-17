import type { Ticket } from "./tickets";

const GITHUB_REMOTE = /^(?:git@github\.com:|(?:ssh|https?):\/\/(?:[^@/]+@)?github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/;

export function parseOrigin(url: string): string | undefined {
  const match = url.trim().match(GITHUB_REMOTE);
  return match ? `${match[1]}/${match[2]}` : undefined;
}

/** Not `#42`: the id is the delegate label's `ticket` value, which `apprentice.ts` holds to one word without `#`. */
export const issueId = (number: number) => `GH-${number}`;

function isPullRequest(raw: Record<string, unknown>): boolean {
  return raw.isPullRequest === true || raw.pull_request !== undefined || (typeof raw.url === "string" && /\/pull\/\d+/.test(raw.url));
}

export function parseIssues(json: unknown): Ticket[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((raw) => {
    if (typeof raw !== "object" || raw === null) return [];
    const r = raw as Record<string, unknown>;
    if (typeof r.number !== "number" || isPullRequest(r)) return [];
    return [
      {
        id: issueId(r.number),
        title: typeof r.title === "string" ? r.title : "",
        status: "open",
        ...(typeof r.url === "string" && { url: r.url }),
        source: "github" as const,
      },
    ];
  });
}
