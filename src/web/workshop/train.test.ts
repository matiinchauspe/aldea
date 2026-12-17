import { describe, expect, test } from "bun:test";
import { trainTarget } from "./train";

describe("the train shortcut", () => {
  const workshops = [{ project: "yunque" }];

  test("trains for the selected workshop", () => {
    expect(trainTarget({ key: "a", typing: false, selection: { project: "yunque" }, workshops })).toBe("yunque");
    expect(trainTarget({ key: "A", typing: false, selection: { project: "yunque" }, workshops })).toBe("yunque");
  });

  test("does nothing while a text field has focus", () => {
    expect(trainTarget({ key: "a", typing: true, selection: { project: "yunque" }, workshops })).toBeUndefined();
  });

  test("does nothing with no workshop selected, the Outskirts open, or the workshop gone", () => {
    expect(trainTarget({ key: "a", typing: false, selection: undefined, workshops })).toBeUndefined();
    expect(trainTarget({ key: "a", typing: false, selection: {}, workshops })).toBeUndefined();
    expect(trainTarget({ key: "a", typing: false, selection: { project: "gone" }, workshops })).toBeUndefined();
  });

  test("ignores the keyboard's auto-repeat, so holding the key trains once", () => {
    expect(trainTarget({ key: "a", repeat: true, typing: false, selection: { project: "yunque" }, workshops })).toBeUndefined();
  });

  test("answers only its own key", () => {
    expect(trainTarget({ key: "n", typing: false, selection: { project: "yunque" }, workshops })).toBeUndefined();
  });
});
