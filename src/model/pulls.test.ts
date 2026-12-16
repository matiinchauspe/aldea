import { describe, expect, test } from "bun:test";
import { parsePulls, refusal, summarizeChecks, type Pull } from "./pulls";

const run = (status: string, conclusion: string, extra: Record<string, unknown> = {}) => ({
  __typename: "CheckRun",
  status,
  conclusion,
  ...extra,
});

describe("summarizeChecks", () => {
  test("no checks is none", () => {
    expect(summarizeChecks([])).toBe("none");
    expect(summarizeChecks(undefined)).toBe("none");
  });

  test("all green is pass, skipped and neutral included", () => {
    expect(
      summarizeChecks([run("COMPLETED", "SUCCESS"), run("COMPLETED", "SKIPPED"), run("COMPLETED", "NEUTRAL")]),
    ).toBe("pass");
  });

  test("a run still going is pending", () => {
    expect(summarizeChecks([run("COMPLETED", "SUCCESS"), run("IN_PROGRESS", "")])).toBe("pending");
    expect(summarizeChecks([run("QUEUED", "")])).toBe("pending");
  });

  test("a failure beats pending and pass", () => {
    expect(summarizeChecks([run("COMPLETED", "SUCCESS"), run("IN_PROGRESS", ""), run("COMPLETED", "FAILURE")])).toBe(
      "fail",
    );
    expect(summarizeChecks([run("COMPLETED", "CANCELLED")])).toBe("fail");
  });

  test("a legacy commit status reads by its state", () => {
    expect(summarizeChecks([{ __typename: "StatusContext", state: "SUCCESS" }])).toBe("pass");
    expect(summarizeChecks([{ __typename: "StatusContext", state: "PENDING" }])).toBe("pending");
    expect(summarizeChecks([{ __typename: "StatusContext", state: "FAILURE" }])).toBe("fail");
  });
});

describe("parsePulls", () => {
  const json = [
    {
      number: 3,
      title: "Old",
      url: "u3",
      isDraft: false,
      labels: [],
      statusCheckRollup: [run("COMPLETED", "SUCCESS", { workflowName: "ci" })],
    },
    {
      number: 7,
      title: "New",
      url: "u7",
      isDraft: true,
      labels: [{ name: "agent:review" }],
      statusCheckRollup: [
        run("COMPLETED", "SUCCESS", { workflowName: "ci" }),
        run("IN_PROGRESS", "", { workflowName: "agent-review" }),
      ],
    },
    { title: "no number" },
  ];

  test("lists newest first, with overall checks and the Fragua run apart", () => {
    const pulls = parsePulls(json);
    expect(pulls.map((p) => p.number)).toEqual([7, 3]);
    expect(pulls[0]).toMatchObject({ checks: "pending", fragua: "pending", draft: true, labels: ["agent:review"] });
    expect(pulls[1]).toMatchObject({ checks: "pass", fragua: "none" });
  });

  test("anything that is not a list is no pulls", () => {
    expect(parsePulls({ message: "Not Found" })).toEqual([]);
  });
});

describe("refusal", () => {
  const pull = (over: Partial<Pull>): Pull => ({
    number: 1,
    title: "t",
    url: "u",
    draft: false,
    checks: "pass",
    fragua: "none",
    labels: [],
    ...over,
  });

  test("a merge needs every check green and a PR that is not a draft", () => {
    expect(refusal(pull({}), "merge")).toBeUndefined();
    for (const checks of ["pending", "fail", "none"] as const) {
      expect(refusal(pull({ checks }), "merge")).toBe(`checks are ${checks}`);
    }
    expect(refusal(pull({ draft: true }), "merge")).toBe("the PR is a draft");
  });

  test("sending to Fragua is refused only when the label is already there, and ignores the checks", () => {
    expect(refusal(pull({ checks: "fail" }), "fragua")).toBeUndefined();
    expect(refusal(pull({ labels: ["agent:review"] }), "fragua")).toBe("agent:review is already on the PR");
  });
});
