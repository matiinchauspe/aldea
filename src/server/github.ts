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

/** Throws a short reason on failure, so the panel can say why the PRs are unavailable. */
export type PullLister = (repo: string) => Promise<unknown>;

export const ghPulls: PullLister = async (repo) => {
  let proc: ReturnType<typeof Bun.spawn>;
  try {
    proc = Bun.spawn(
      ["gh", "pr", "list", "--repo", repo, "--state", "open", "--limit", "50", "--json", "number,title,url,isDraft,labels,statusCheckRollup"],
      { stdout: "pipe", stderr: "pipe", timeout: 20_000 },
    );
  } catch {
    throw new Error("gh is not installed");
  }
  const [out, err, code] = await Promise.all([
    new Response(proc.stdout as ReadableStream).text(),
    new Response(proc.stderr as ReadableStream).text(),
    proc.exited,
  ]);
  if (code !== 0) throw new Error(err.trim().split("\n")[0] || `gh exited ${code}`);
  return JSON.parse(out) as unknown;
};
