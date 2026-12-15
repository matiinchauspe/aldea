import { describe, expect, test } from "bun:test";
import { clockTime, dayGrade, hourOf, lanternsLit, nightFinish, phaseAt, skyAt, timeOfHour, vignetteAt, type Phase } from "./daylight";

describe("daylight", () => {
  test("noon is plain daylight and midnight is full night", () => {
    expect(skyAt(12)).toMatchObject({ tint: "#ffffff", night: 0 });
    expect(skyAt(0).night).toBe(1);
    expect(skyAt(23.5).night).toBe(1);
  });

  test("dusk darkens between the golden hour and night", () => {
    const evening = [17, 18, 19, 20, 21].map((h) => skyAt(h).night);
    expect(evening).toEqual([...evening].sort((a, b) => a - b));
    expect(evening[0]).toBeLessThan(0.05);
    expect(evening.at(-1)).toBe(1);
  });

  test("dawn and dusk shade in gradually, never in one jump", () => {
    const channels = (hour: number) => {
      const { tint, night } = skyAt(hour);
      const n = parseInt(tint.slice(1), 16);
      return [night * 255, (n >> 16) & 255, (n >> 8) & 255, n & 255];
    };
    for (const [from, to] of [[5, 8.5], [16.5, 20.5]] as const) {
      for (let hour = from; hour < to; hour += 1 / 60) {
        const a = channels(hour);
        const b = channels(hour + 1 / 60);
        for (let i = 0; i < a.length; i++) expect(Math.abs(a[i]! - b[i]!)).toBeLessThan(4);
      }
    }
  });

  test("the lanterns are lit at night and dark at noon", () => {
    expect(lanternsLit(skyAt(22.5))).toBe(true);
    expect(lanternsLit(skyAt(11))).toBe(false);
  });

  test("the sun casts nothing at night and swings across the village by day", () => {
    expect(skyAt(23).sun.strength).toBe(0);
    expect(skyAt(3).sun.strength).toBe(0);
    const morning = skyAt(9).sun;
    const evening = skyAt(17).sun;
    expect(morning.strength).toBeGreaterThan(0.2);
    expect(Math.sign(morning.dx)).toBe(-Math.sign(evening.dx));
    expect(Math.hypot(skyAt(12).sun.dx, skyAt(12).sun.dy)).toBeLessThan(Math.hypot(morning.dx, morning.dy));
  });

  test("the hour follows the real clock", () => {
    expect(hourOf(new Date(2026, 11, 14, 22, 30, 0))).toBeCloseTo(22.5);
  });

  test("the clock reads the local time as two digits each", () => {
    expect(clockTime(new Date(2026, 11, 14, 7, 5, 0))).toBe("07:05");
    expect(clockTime(new Date(2026, 11, 14, 22, 30, 0))).toBe("22:30");
  });

  test("a forced hour reads as the same two-digit time", () => {
    expect(timeOfHour(7 + 5 / 60)).toBe("07:05");
    expect(timeOfHour(22.5)).toBe("22:30");
    expect(timeOfHour(24)).toBe("00:00");
  });
});

describe("nightFinish", () => {
  const alphaOf = (rgba: string) => Number(rgba.slice(rgba.lastIndexOf(",") + 1, -1));

  test("leaves the day untouched, so the day finish stays free for its own grade", () => {
    expect(nightFinish(skyAt(12).night)).toBeUndefined();
    expect(nightFinish(skyAt(16).night)).toBeUndefined();
  });

  test("at night, cools the sky's top, deepens the ground below it and hazes the glows", () => {
    const finish = nightFinish(skyAt(22.5).night)!;
    expect(alphaOf(finish.top)).toBeCloseTo(0.06);
    expect(alphaOf(finish.bottom)).toBeCloseTo(0.1);
    expect(finish.halo).toBeCloseTo(0.22);
  });

  test("fades in with the dusk rather than switching on", () => {
    const strengths = [18, 19, 19.6, 20, 20.5].map((h) => nightFinish(skyAt(h).night)?.halo ?? 0);
    expect(strengths).toEqual([...strengths].sort((a, b) => a - b));
    for (let i = 1; i < strengths.length; i++) expect(strengths[i]! - strengths[i - 1]!).toBeLessThan(0.1);
  });
});

describe("dayGrade", () => {
  const alphaOf = (rgba: string) => Number(rgba.slice(rgba.lastIndexOf(",") + 1, -1));
  const rgbOf = (rgba: string) => rgba.slice(rgba.indexOf("(") + 1, rgba.lastIndexOf(",")).split(",").map(Number);

  test("by day, warms the top of the frame and cools the bottom", () => {
    const grade = dayGrade(skyAt(12).night)!;
    const [tr, , tb] = rgbOf(grade.top);
    const [br, , bb] = rgbOf(grade.bottom);
    expect(tr).toBeGreaterThan(tb!);
    expect(bb).toBeGreaterThan(br!);
    expect(alphaOf(grade.top)).toBeCloseTo(0.07);
    expect(alphaOf(grade.bottom)).toBeCloseTo(0.06);
  });

  test("leaves the full night to the night finish", () => {
    expect(dayGrade(skyAt(22.5).night)).toBeUndefined();
  });

  test("hands over to the night grade through the dusk rather than switching", () => {
    const strengths = [18, 19, 19.6, 20].map((h) => alphaOf(dayGrade(skyAt(h).night)!.top));
    expect(strengths).toEqual([...strengths].sort((a, b) => b - a));
  });
});

describe("vignetteAt", () => {
  test("darkens the rim by day as the prototype does", () => {
    expect(vignetteAt(skyAt(12).night)).toBeCloseTo(0.42);
  });

  test("keeps the approved night rim", () => {
    expect(vignetteAt(skyAt(22.5).night)).toBeCloseTo(0.22);
  });
});

describe("phaseAt", () => {
  const light: Record<Phase, (hour: number) => boolean> = {
    night: (h) => skyAt(h).night === 1,
    dawn: (h) => skyAt(h).night > 0 && skyAt(h).night < 1 && h < 12,
    day: (h) => skyAt(h).night === 0 && skyAt(h).tint === "#ffffff",
    golden: (h) => skyAt(h).night > 0 && skyAt(h).night <= 0.18 && h > 12,
    dusk: (h) => skyAt(h).night > 0.18 && skyAt(h).night < 1 && h > 12,
  };

  test("every minute of the day is named for the light it has", () => {
    for (let minute = 0; minute < 24 * 60; minute++) {
      const hour = minute / 60;
      expect(light[phaseAt(hour)](hour), `${hour}h read as ${phaseAt(hour)}`).toBe(true);
    }
  });

  test("the five phases follow one another around the clock", () => {
    const seen: Phase[] = [];
    for (let minute = 0; minute < 24 * 60; minute++) {
      const phase = phaseAt(minute / 60);
      if (seen.at(-1) !== phase) seen.push(phase);
    }
    expect(seen).toEqual(["night", "dawn", "day", "golden", "dusk", "night"]);
  });

  test("a phase boundary falls where the light changes character", () => {
    expect(phaseAt(5)).toBe("night");
    expect(phaseAt(5.01)).toBe("dawn");
    expect(phaseAt(8.5)).toBe("day");
    expect(phaseAt(16.5)).toBe("day");
    expect(phaseAt(16.51)).toBe("golden");
    expect(phaseAt(18.81)).toBe("dusk");
    expect(phaseAt(20.5)).toBe("night");
  });
});
