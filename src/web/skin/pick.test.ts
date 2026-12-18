import { describe, expect, test } from "bun:test";
import type { Apprentice, Workshop } from "../../model/village";
import { hovered, pick, reselect } from "./pick";

const workshop = (project: string): Workshop => ({
  project,
  name: project,
  plot: { x: 0, y: 0 },
  inForge: false,
  tier: "cabin",
});
const person = (id: string): Apprentice => ({ id, project: "yunque", place: "workshop", nameplate: id, facts: { ended: false, waitingForHuman: false } });

const yunque = workshop("yunque");
const outline: [number, number][] = [[100, 100], [300, 100], [300, 300], [100, 300]];
const buildings = [{ workshop: yunque, outline, reach: outline }];

describe("pick", () => {
  test("a click where a person stands over a building selects the person", () => {
    const ana = person("ana");
    const people = [{ apprentice: ana, left: 190, top: 180, right: 210, bottom: 240 }];
    expect(pick(200, 200, { people, buildings })).toEqual({ kind: "apprentice", apprentice: ana });
  });

  test("the person drawn last wins when two overlap", () => {
    const [back, front] = [person("back"), person("front")];
    const box = { left: 0, top: 0, right: 50, bottom: 50 };
    const hit = pick(20, 20, { people: [{ apprentice: back, ...box }, { apprentice: front, ...box }] });
    expect(hit).toEqual({ kind: "apprentice", apprentice: front });
  });

  test("a click on the building away from any person selects the workshop", () => {
    expect(pick(120, 120, { buildings })).toEqual({ kind: "workshop", workshop: yunque });
  });

  test("a tool plaque is only paint, so a click on it lands on the building under it", () => {
    const plaqueAt = { x: 250, y: 150 };
    expect(pick(plaqueAt.x, plaqueAt.y, { buildings })).toEqual({ kind: "workshop", workshop: yunque });
  });

  test("a click on empty ground selects nothing", () => {
    expect(pick(10, 10, { buildings })).toBeUndefined();
  });

  test("of two overlapping buildings the one drawn in front wins", () => {
    const other = workshop("fragua");
    const hit = pick(150, 150, { buildings: [{ workshop: yunque, outline, reach: outline }, { workshop: other, outline, reach: outline }] });
    expect(hit).toEqual({ kind: "workshop", workshop: other });
  });

  test("a click on a nameplate opens its apprentice, even over another person and a building", () => {
    const [ana, bo] = [person("ana"), person("bo")];
    const plates = [{ left: 150, top: 150, width: 80, height: 16, target: { kind: "apprentice" as const, apprentice: ana } }];
    const people = [{ apprentice: bo, left: 140, top: 140, right: 240, bottom: 240 }];
    expect(pick(160, 155, { plates, people, buildings })).toEqual({ kind: "apprentice", apprentice: ana });
  });

  test("a click on a cluster badge flies to the crowd rather than picking someone in it", () => {
    const ana = person("ana");
    const plates = [{ left: 150, top: 150, width: 80, height: 16, target: { kind: "cluster" as const, at: [10, 20] as [number, number], label: "Grove · 2", ids: ["ana", "bo"] } }];
    const people = [{ apprentice: ana, left: 140, top: 140, right: 240, bottom: 240 }];
    expect(pick(160, 155, { plates, people, buildings })).toEqual({ kind: "cluster", at: [10, 20], label: "Grove · 2", ids: ["ana", "bo"] });
  });

  test("of two overlapping plates the one drawn last wins", () => {
    const [ana, bo] = [person("ana"), person("bo")];
    const box = { left: 0, top: 0, width: 50, height: 16 };
    const plates = [
      { ...box, target: { kind: "apprentice" as const, apprentice: ana } },
      { ...box, target: { kind: "apprentice" as const, apprentice: bo } },
    ];
    expect(pick(10, 10, { plates })).toEqual({ kind: "apprentice", apprentice: bo });
  });

  test("a person wins over the camp, and the camp over a building under it", () => {
    const ana = person("ana");
    const camp: [number, number][] = [[100, 100], [200, 100], [200, 200], [100, 200]];
    expect(pick(150, 150, { camp, buildings })).toEqual({ kind: "outskirts" });
    expect(pick(150, 150, { people: [{ apprentice: ana, left: 140, top: 140, right: 160, bottom: 160 }], camp, buildings })).toEqual({ kind: "apprentice", apprentice: ana });
  });

  test("the picking order is plate, then apprentice, then camp, then building", () => {
    const ana = person("ana");
    const camp: [number, number][] = [[100, 100], [300, 100], [300, 300], [100, 300]];
    const plates = [{ left: 190, top: 190, width: 20, height: 20, target: { kind: "workshop" as const, workshop: yunque } }];
    const people = [{ apprentice: ana, left: 180, top: 180, right: 220, bottom: 220 }];
    expect(pick(200, 200, { plates, people, camp, buildings })).toEqual({ kind: "workshop", workshop: yunque });
    expect(pick(185, 185, { plates, people, camp, buildings })).toEqual({ kind: "apprentice", apprentice: ana });
    expect(pick(120, 120, { plates, people, camp, buildings })).toEqual({ kind: "outskirts" });
    expect(pick(120, 120, { plates, people, buildings })).toEqual({ kind: "workshop", workshop: yunque });
  });
});

describe("the Forge", () => {
  const herreria = workshop("tenaza");
  const bays = [
    { workshop: yunque, outline, reach: outline, forge: true },
    { workshop: herreria, outline: outline.map(([x, y]) => [x + 200, y] as [number, number]), reach: outline, forge: true },
  ];

  test("a click on any bay opens the Forge, never the station under the pointer", () => {
    expect(pick(150, 150, { buildings: bays })).toEqual({ kind: "forge" });
    expect(pick(350, 150, { buildings: bays })).toEqual({ kind: "forge" });
  });

  test("a pill on its plaque opens that station, over the plaque and the bays", () => {
    const plates = [
      { left: 100, top: 100, width: 200, height: 40, target: { kind: "forge" as const } },
      { left: 110, top: 120, width: 40, height: 14, target: { kind: "workshop" as const, workshop: herreria } },
    ];
    expect(pick(120, 125, { plates, buildings: bays })).toEqual({ kind: "workshop", workshop: herreria });
    expect(pick(250, 105, { plates, buildings: bays })).toEqual({ kind: "forge" });
  });

  test("hovering a bay marks no station", () => {
    expect(hovered(150, 150, [], bays)).toBeUndefined();
    expect(hovered(150, 150, [], [...bays, { workshop: herreria, outline, reach: outline }])).toBe("tenaza");
  });
});

describe("reselect", () => {
  const hit = { kind: "workshop" as const, workshop: yunque };

  test("a click on the workshop the caller already closed selects it again", () => {
    expect(reselect(hit, undefined)).toEqual({ workshop: yunque });
  });

  test("a click on the selected workshop changes nothing", () => {
    expect(reselect(hit, "yunque")).toBeUndefined();
  });

  test("a click on the ground clears a selection", () => {
    expect(reselect(undefined, "yunque")).toEqual({ workshop: undefined });
  });

  test("a click on the ground with nothing selected changes nothing", () => {
    expect(reselect(undefined, undefined)).toBeUndefined();
  });

  test("a station picked from the Forge's plaque keeps where it came from, so its panel can lead back", () => {
    expect(reselect({ ...hit, via: "forge" }, undefined)).toEqual({ workshop: yunque, via: "forge" });
  });
});
