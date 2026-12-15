import { describe, expect, test } from "bun:test";
import { arrange, overlap, RANK, type Box, type Plate } from "./declutter";

const plate = (rank: number, box: Box, slides = false): Plate => ({ rank, box, slides, draw() {} });
const at = (left: number, top: number, width = 80, height = 20): Box => ({ left, top, width, height });
const boxes = (placed: ReturnType<typeof arrange>) => placed.map(({ plate: p, dy }) => ({ ...p.box, top: p.box.top + dy }));

describe("plates never stack", () => {
  test("a plate that clashes with a higher rank yields", () => {
    const plaque = plate(RANK.plaque, at(0, 0, 120, 44));
    const cluster = plate(RANK.cluster, at(20, 10));
    const tag = plate(RANK.tag, at(40, 20));
    const placed = arrange([tag, cluster, plaque]);
    expect(placed.map((p) => p.plate)).toEqual([plaque]);
  });

  test("a waiting plate is placed before a tag even when the tag came first", () => {
    const tag = plate(RANK.tag, at(0, 0));
    const waiting = plate(RANK.waiting, at(10, 5));
    expect(arrange([tag, waiting]).map((p) => p.plate)).toEqual([waiting]);
  });

  test("a waiting plate slides clear of the plaque instead of vanishing", () => {
    const plaque = plate(RANK.plaque, at(0, 100, 120, 44));
    const waiting = plate(RANK.waiting, at(30, 110), true);
    const placed = arrange([plaque, waiting]);
    expect(placed).toHaveLength(2);
    expect(placed[1]!.dy).toBeLessThan(0);
    expect(overlap(boxes(placed)[0]!, boxes(placed)[1]!)).toBe(false);
  });

  test("two waiting plates both show, one above the other", () => {
    const a = plate(RANK.waiting, at(0, 100), true);
    const b = plate(RANK.waiting, at(0, 100), true);
    const shown = boxes(arrange([a, b]));
    expect(shown).toHaveLength(2);
    expect(overlap(shown[0]!, shown[1]!)).toBe(false);
  });

  test("a waiting plate shows even when it cannot get clear", () => {
    const wall = Array.from({ length: 12 }, (_, i) => plate(RANK.plaque, at(0, i * 22)));
    const waiting = plate(RANK.waiting, at(0, 100), false);
    expect(arrange([...wall, waiting]).some((p) => p.plate === waiting)).toBe(true);
  });

  test("whatever is drawn never overlaps, for any crowd", () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const crowd = Array.from({ length: 60 }, () =>
      plate([RANK.plaque, RANK.workshop, RANK.cluster, RANK.tag][Math.floor(rand() * 4)]!, at(rand() * 400, rand() * 300, 40 + rand() * 80, 16 + rand() * 12), rand() < 0.3),
    );
    const shown = boxes(arrange(crowd));
    for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) expect(overlap(shown[i]!, shown[j]!)).toBe(false);
  });
});
