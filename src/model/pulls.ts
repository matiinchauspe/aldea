export type ChecksState = "pass" | "fail" | "pending" | "none";

export interface Pull {
  number: number;
  title: string;
  url: string;
  draft: boolean;
  checks: ChecksState;
  fragua: ChecksState;
  labels: string[];
}

/** Adding this label is what starts a Fragua run. */
export const FRAGUA_LABEL = "agent:review";

const FAILED = new Set(["FAILURE", "TIMED_OUT", "CANCELLED", "ACTION_REQUIRED", "STARTUP_FAILURE", "STALE", "ERROR"]);
const PASSED = new Set(["SUCCESS", "NEUTRAL", "SKIPPED"]);
/** Fragua's workflow is `agent-review`; the check's own name varies with the repo's job label. */
const FRAGUA = /agent[- ]review|fragua/i;

type Entry = Record<string, unknown>;

function entryState(entry: Entry): Exclude<ChecksState, "none"> {
  // A CheckRun reports status and conclusion; a plain commit status reports only state.
  const conclusion = typeof entry.conclusion === "string" ? entry.conclusion : "";
  const state = typeof entry.state === "string" ? entry.state : "";
  const status = typeof entry.status === "string" ? entry.status : state ? "COMPLETED" : "";
  if (status !== "COMPLETED") return "pending";
  const verdict = conclusion || state;
  if (FAILED.has(verdict)) return "fail";
  if (PASSED.has(verdict)) return "pass";
  return "pending";
}

export function summarizeChecks(rollup: unknown): ChecksState {
  if (!Array.isArray(rollup) || rollup.length === 0) return "none";
  const states = rollup.filter((e): e is Entry => typeof e === "object" && e !== null).map(entryState);
  if (states.includes("fail")) return "fail";
  if (states.includes("pending")) return "pending";
  return states.length > 0 ? "pass" : "none";
}

function isFragua(entry: unknown): boolean {
  if (typeof entry !== "object" || entry === null) return false;
  const e = entry as Entry;
  return [e.workflowName, e.name, e.context].some((v) => typeof v === "string" && FRAGUA.test(v));
}

/** Parses the output of `gh pr list --json number,title,url,isDraft,labels,statusCheckRollup`. */
export function parsePulls(json: unknown): Pull[] {
  if (!Array.isArray(json)) return [];
  const pulls: Pull[] = [];
  for (const raw of json) {
    if (typeof raw !== "object" || raw === null) continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.number !== "number" || typeof r.url !== "string") continue;
    const rollup = Array.isArray(r.statusCheckRollup) ? r.statusCheckRollup : [];
    const labels = Array.isArray(r.labels)
      ? r.labels.flatMap((l) =>
          typeof l === "object" && l !== null && typeof (l as Entry).name === "string"
            ? [(l as Entry).name as string]
            : [],
        )
      : [];
    pulls.push({
      number: r.number,
      title: typeof r.title === "string" ? r.title : "",
      url: r.url,
      draft: r.isDraft === true,
      checks: summarizeChecks(rollup),
      fragua: summarizeChecks(rollup.filter(isFragua)),
      labels,
    });
  }
  return pulls.sort((a, b) => b.number - a.number);
}

export type PullAction = "fragua" | "merge";

function mergeRefusal(pull: Pick<Pull, "draft" | "checks">): string | undefined {
  if (pull.draft) return "the PR is a draft";
  if (pull.checks !== "pass") return `checks are ${pull.checks}`;
  return undefined;
}

export function isReady(pull: Pick<Pull, "draft" | "checks">): boolean {
  return mergeRefusal(pull) === undefined;
}

export function refusal(pull: Pull, action: PullAction): string | undefined {
  if (action === "merge") return mergeRefusal(pull);
  // GitHub fires no event for a label that is already there, so adding it again would silently do nothing.
  return pull.labels.includes(FRAGUA_LABEL) ? `${FRAGUA_LABEL} is already on the PR` : undefined;
}
