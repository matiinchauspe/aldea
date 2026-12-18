import { afterEach, expect, test } from "bun:test";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fraguaLock, pullActions, parseCommitCount } from "./github";

test("reads the bare count gh prints, and nothing else", () => {
  expect(parseCommitCount("1234\n")).toBe(1234);
  expect(parseCommitCount("null\n")).toBeUndefined();
  expect(parseCommitCount("")).toBeUndefined();
  expect(parseCommitCount('{"message":"Not Found"}')).toBeUndefined();
});

const dirs: string[] = [];
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function fakeGh(exit: number, stderr = "") {
  const dir = mkdtempSync(join(tmpdir(), "aldea-gh-"));
  dirs.push(dir);
  const log = join(dir, "calls");
  const bin = join(dir, "gh");
  writeFileSync(bin, `#!/bin/sh\necho "$@" >> '${log}'\necho '${stderr}' >&2\nexit ${exit}\n`);
  chmodSync(bin, 0o755);
  return { bin, calls: () => readFileSync(log, "utf8").trim().split("\n") };
}

test("the label and the merge go to the PR of the named repo, and nothing else", async () => {
  const { bin, calls } = fakeGh(0);
  const actions = pullActions(bin);
  await actions.addLabel("me/yunque", 7, "agent:review");
  await actions.merge("me/yunque", 7);
  expect(calls()).toEqual([
    "pr edit 7 --repo me/yunque --add-label agent:review",
    "pr merge 7 --repo me/yunque --merge",
  ]);
});

test("a failing gh throws its first stderr line", async () => {
  const { bin } = fakeGh(1, "GraphQL: not allowed\nsecond line");
  await expect(pullActions(bin).merge("me/yunque", 7)).rejects.toThrow("GraphQL: not allowed");
});

test("the lock is read from the default branch's contents, found or not", async () => {
  const found = fakeGh(0);
  expect(await fraguaLock(found.bin)("me/yunque")).toBe(true);
  expect(found.calls()).toEqual(["api repos/me/yunque/contents/.fragua/lock"]);
  expect(await fraguaLock(fakeGh(1, "gh: Not Found (HTTP 404)").bin)("me/other")).toBe(false);
});

test("a lock check that fails for another reason throws instead of reading as not installed", async () => {
  await expect(fraguaLock(fakeGh(1, "gh: Bad credentials (HTTP 401)").bin)("me/yunque")).rejects.toThrow("HTTP 401");
});
