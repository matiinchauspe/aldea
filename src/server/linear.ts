import type { Ticket } from "../model/tickets";

const ENDPOINT = "https://api.linear.app/graphql";

const QUERY = `query($team: String!) {
  issues(first: 50, orderBy: updatedAt, filter: { team: { key: { eq: $team } }, state: { type: { nin: ["completed", "canceled"] } } }) {
    nodes { identifier title url state { name } }
  }
}`;

/** The one seam to Linear: tests hand in a fake, the live app passes the global `fetch`. */
export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

export function parseIssues(json: unknown): Ticket[] | undefined {
  const nodes = (json as { data?: { issues?: { nodes?: unknown } } } | null)?.data?.issues?.nodes;
  if (!Array.isArray(nodes)) return undefined;
  return nodes.flatMap((node) => {
    const n = node as { identifier?: unknown; title?: unknown; url?: unknown; state?: { name?: unknown } };
    if (typeof n.identifier !== "string" || typeof n.title !== "string") return [];
    return [
      {
        id: n.identifier,
        title: n.title,
        status: typeof n.state?.name === "string" ? n.state.name : "",
        url: typeof n.url === "string" ? n.url : undefined,
        source: "linear" as const,
      },
    ];
  });
}

/** Throws a short reason when Linear cannot be read; the caller turns it into an unavailable source. */
export async function fetchOpenIssues(team: string, apiKey: string | undefined, fetcher: Fetcher): Promise<Ticket[]> {
  if (!apiKey) throw new Error("LINEAR_API_KEY is not set");
  let response: Response;
  try {
    // Linear's personal API keys go in `Authorization` as they are, without a `Bearer` prefix.
    response = await fetcher(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: apiKey },
      body: JSON.stringify({ query: QUERY, variables: { team } }),
    });
  } catch {
    throw new Error("Linear is unreachable");
  }
  if (!response.ok) throw new Error(`Linear answered ${response.status}`);
  const issues = parseIssues(await response.json().catch(() => undefined));
  if (issues === undefined) throw new Error(`Linear returned no issues for team ${team}`);
  return issues;
}
