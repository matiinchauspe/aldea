import { describe, expect, test } from "bun:test";
import { startupNotes } from "./startup";

describe("startupNotes", () => {
  test("names what an unset ALDEA_WORKSPACE disables, in one line", () => {
    const notes = startupNotes({});
    expect(notes).toHaveLength(1);
    for (const word of ["ALDEA_WORKSPACE", "tickets", "batons", "Delegate", "Train", "Shell"]) expect(notes[0]).toContain(word);
  });

  test("an empty ALDEA_WORKSPACE counts as unset", () => {
    expect(startupNotes({ ALDEA_WORKSPACE: "" })).toHaveLength(1);
  });

  test("prints nothing when it is set", () => {
    expect(startupNotes({ ALDEA_WORKSPACE: "/ws" })).toEqual([]);
  });
});
