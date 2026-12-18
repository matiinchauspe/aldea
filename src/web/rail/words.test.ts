import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(import.meta.dir, "../..");

describe("agent words", () => {
  test("are built in one place, so the tooltip, the canvas and the rail cannot word an agent apart", () => {
    const builders = [...new Bun.Glob("**/*.{ts,tsx}").scanSync(SRC)]
      .filter((file) => !file.endsWith(".test.ts"))
      .filter((file) => /"agent(Since|Waiting)"/.test(readFileSync(join(SRC, file), "utf8")));
    expect(builders).toEqual(["web/rail/words.ts"]);
  });
});
