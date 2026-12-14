const QUERY = `query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) { defaultBranchRef { target { ... on Commit { history { totalCount } } } } }
}`;

/** `gh ... --jq` prints the bare count; anything else (an error body, an empty repo's `null`) is no count. */
export function parseCommitCount(stdout: string): number | undefined {
  const text = stdout.trim();
  if (!/^\d+$/.test(text)) return undefined;
  return Number(text);
}

export type CommitCounter = (repo: string) => Promise<number | undefined>;

export const ghCommitCount: CommitCounter = async (repo) => {
  const [owner, name] = repo.split("/");
  try {
    const proc = Bun.spawn(
      ["gh", "api", "graphql", "-f", `query=${QUERY}`, "-f", `owner=${owner}`, "-f", `name=${name}`, "--jq", ".data.repository.defaultBranchRef.target.history.totalCount"],
      { stdout: "pipe", stderr: "ignore", timeout: 20_000 },
    );
    const out = await new Response(proc.stdout).text();
    return (await proc.exited) === 0 ? parseCommitCount(out) : undefined;
  } catch {
    return undefined;
  }
};
