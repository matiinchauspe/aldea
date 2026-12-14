import { expect, test } from "bun:test";
import { parseCommitCount } from "./github";

test("reads the bare count gh prints, and nothing else", () => {
  expect(parseCommitCount("1234\n")).toBe(1234);
  expect(parseCommitCount("null\n")).toBeUndefined();
  expect(parseCommitCount("")).toBeUndefined();
  expect(parseCommitCount('{"message":"Not Found"}')).toBeUndefined();
});
