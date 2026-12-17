import { describe, expect, test } from "bun:test";
import { issueId, parseIssues, parseOrigin } from "./issues";

describe("parseOrigin", () => {
  test("reads owner/name from the GitHub remote forms git prints", () => {
    for (const url of [
      "git@github.com:me/aldea.git",
      "git@github.com:me/aldea",
      "ssh://git@github.com/me/aldea.git",
      "https://github.com/me/aldea.git",
      "https://github.com/me/aldea",
      "https://token@github.com/me/aldea.git\n",
    ]) {
      expect(parseOrigin(url)).toBe("me/aldea");
    }
  });

  test("a remote off GitHub, or no remote at all, gives no repo", () => {
    expect(parseOrigin("git@gitlab.com:me/aldea.git")).toBeUndefined();
    expect(parseOrigin("/srv/git/aldea.git")).toBeUndefined();
    expect(parseOrigin("")).toBeUndefined();
  });
});

describe("parseIssues", () => {
  test("lists each open issue as a github ticket whose id is one word", () => {
    const issues = parseIssues([{ number: 42, title: "Fix it", url: "https://github.com/me/aldea/issues/42" }]);
    expect(issues).toEqual([
      { id: "GH-42", title: "Fix it", status: "open", url: "https://github.com/me/aldea/issues/42", source: "github" },
    ]);
    expect(issueId(42)).toMatch(/^[\w@.:/+~-]+$/);
  });

  test("an issue that is a pull request is not a ticket", () => {
    const issues = parseIssues([
      { number: 7, title: "A PR", url: "https://github.com/me/aldea/pull/7" },
      { number: 8, title: "Also a PR", url: "https://github.com/me/aldea/issues/8", pull_request: {} },
      { number: 9, title: "Flagged", url: "https://github.com/me/aldea/issues/9", isPullRequest: true },
      { number: 10, title: "Issue", url: "https://github.com/me/aldea/issues/10" },
    ]);
    expect(issues.map((i) => i.id)).toEqual(["GH-10"]);
  });

  test("anything that is not a list of issues gives none", () => {
    expect(parseIssues({ message: "Not Found" })).toEqual([]);
    expect(parseIssues([{ title: "no number" }])).toEqual([]);
  });
});
