import { describe, expect, test } from "bun:test";
import { AA, contrast, over } from "./contrast";
import { PLAQUE_INK } from "./forge";
import { LABEL_PAIRS } from "./plates";
import { SIGN_INK } from "./scene";

describe("every label meets WCAG AA", () => {
  for (const { name, fg, bg, translucent } of LABEL_PAIRS) {
    test(name, () => {
      // A translucent plate is judged over white, the lightest thing it can ever sit on.
      const behind = translucent ? over(bg, "#ffffff") : bg;
      expect(contrast(fg, behind)).toBeGreaterThanOrEqual(AA);
    });
  }

  test("the Forge plaque", () => {
    for (const ink of [PLAQUE_INK.title, PLAQUE_INK.names]) {
      for (const board of [PLAQUE_INK.boardTop, PLAQUE_INK.boardBottom]) expect(contrast(ink, board)).toBeGreaterThanOrEqual(AA);
    }
  });

  test("the village sign", () => {
    for (const ink of [SIGN_INK.title, SIGN_INK.subtitle]) {
      for (const board of [SIGN_INK.boardTop, SIGN_INK.boardBottom]) expect(contrast(ink, board)).toBeGreaterThanOrEqual(AA);
    }
    expect(contrast(SIGN_INK.counts, SIGN_INK.countsBg)).toBeGreaterThanOrEqual(AA);
  });
});
