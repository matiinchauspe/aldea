import { describe, expect, test } from "bun:test";
import type { Apprentice, Workshop } from "../../model/village";
import { pick } from "./pick";

const workshop = (project: string): Workshop => ({
  project,
  name: project,
  plot: { x: 0, y: 0 },
  inForge: false,
  tier: "cabin",
});
const person = (id: string): Apprentice => ({ id, project: "yunque", place: "workshop", nameplate: id });

const yunque = workshop("yunque");
const outline: [number, number][] = [[100, 100], [300, 100], [300, 300], [100, 300]];
const buildings = [{ workshop: yunque, outline }];

describe("pick", () => {
  test("a click where a person stands over a building selects the person", () => {
    const ana = person("ana");
    const people = [{ apprentice: ana, left: 190, top: 180, right: 210, bottom: 240 }];
    expect(pick(200, 200, people, buildings)).toEqual({ kind: "apprentice", apprentice: ana });
  });

  test("the person drawn last wins when two overlap", () => {
    const [back, front] = [person("back"), person("front")];
    const box = { left: 0, top: 0, right: 50, bottom: 50 };
    const hit = pick(20, 20, [{ apprentice: back, ...box }, { apprentice: front, ...box }], []);
    expect(hit).toEqual({ kind: "apprentice", apprentice: front });
  });

  test("a click on the building away from any person selects the workshop", () => {
    expect(pick(120, 120, [], buildings)).toEqual({ kind: "workshop", workshop: yunque });
  });

  test("a tool plaque is only paint, so a click on it lands on the building under it", () => {
    const plaqueAt = { x: 250, y: 150 };
    expect(pick(plaqueAt.x, plaqueAt.y, [], buildings)).toEqual({ kind: "workshop", workshop: yunque });
  });

  test("a click on empty ground selects nothing", () => {
    expect(pick(10, 10, [], buildings)).toBeUndefined();
  });

  test("of two overlapping buildings the one drawn in front wins", () => {
    const other = workshop("fragua");
    const hit = pick(150, 150, [], [{ workshop: yunque, outline }, { workshop: other, outline }]);
    expect(hit).toEqual({ kind: "workshop", workshop: other });
  });
});
