import { describe, expect, test } from "bun:test";
import { parseBoard } from "../../model/board";
import { parseSheet } from "../../model/sheet";
import { buildVillage, NO_SOURCES } from "../../model/village";
import { layoutKey } from "./layoutKey";

const board = parseBoard({ sessions: ["alpha", "beta", "gamma", "delta", "epsilon", "zeta"].map((project, i) => ({ id: `s${i}`, project })) })!;
const sheet = parseSheet(`[beta]\nbarrio = "herreria"\n\n[gamma]\nedificio = "mill"\ncolor = "#336699"\n`);
if (!sheet.ok) throw new Error("the fixture sheet does not parse");

const village = buildVillage(board, { ...NO_SOURCES, sheet: sheet.sheet });

// Math.cos and Math.sin can differ in the last digit between macOS and the Linux CI runs on.
const to6 = (n: number): string => (Number(n.toFixed(6)) + 0).toFixed(6);
const roundedKey = (key: string): string => key.replace(/(?<![\w.])-?\d+\.\d+/g, (n) => to6(Number(n)));

// Literal on purpose: a skin ticket that moves a building fails here, and the fix is to undo the move,
// never to regenerate these values.
describe("the layout guard", () => {
  test("a village whose workshops and sheet are fixed keeps its layout key", () => {
    expect(roundedKey(layoutKey(village))).toBe(
      "2|-19.798990,19.798990|alpha,11.886144,1.189405,cabin,undefined,false;beta,-7.700000,-4.800000,cabin,undefined,true;delta,4.094902,10.425729,cabin,undefined,false;epsilon,-1.269760,-12.095535,cabin,undefined,false;gamma,6.977263,-5.772185,cabin,mill,false;zeta,-8.937844,14.295067,cabin,undefined,false|f.0,f.3,grove.1.0,grove.2.0,quarry.0,lake.0,quarry.1,lake.1,quarry.2,lake.2,quarry.3,lake.3,quarry.4,lake.4,quarry.5,lake.5,forest.0,forest.1,forest.2,forest.3,forest.4,gold.0,gold.1,hunting.0,hunting.1",
    );
  });

  test("a village whose workshops and sheet are fixed keeps every workshop's plot", () => {
    expect(Object.fromEntries(village.workshops.map((w) => [w.project, [to6(w.plot.x), to6(w.plot.y)]]))).toEqual({
      alpha: ["11.886144", "1.189405"],
      beta: ["-7.700000", "-4.800000"],
      delta: ["4.094902", "10.425729"],
      epsilon: ["-1.269760", "-12.095535"],
      gamma: ["6.977263", "-5.772185"],
      zeta: ["-8.937844", "14.295067"],
    });
  });
});
