import { describe, expect, test } from "bun:test";
import type { Sheet } from "../../model/sheet";
import { buildVillage, type Village } from "../../model/village";
import { allPockets, centreOf, obstaclesOf, roomAt } from "./sites";

function city(n: number, commits: number): Village {
  const sheet: Sheet = new Map();
  const counts: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const name = `proj-${String(i).padStart(2, "0")}`;
    sheet.set(name, { forge: false, repo: `o/${name}` });
    counts[`o/${name}`] = commits;
  }
  for (const tool of ["yunque", "tenaza", "crisol", "buril"]) sheet.set(tool, { forge: true });
  const sessions = [...sheet.keys()].map((project, i) => ({ id: `s${i}`, project }));
  return buildVillage({ sessions }, { sheet, slots: {}, commits: counts, outside: new Set() });
}

const CITIES = [city(6, 0), city(15, 300), city(40, 2000), city(60, 2000)];

describe("site centres", () => {
  test("a site's centre is never cramped worse than its pocket, and stays near it", () => {
    for (const v of CITIES) {
      const ob = obstaclesOf(v);
      for (const p of allPockets(v).filter((p) => p.kind !== "grove")) {
        const c = centreOf(p, ob);
        expect(c.room).toBeGreaterThanOrEqual(roomAt(p.at, ob, p));
        expect(Math.hypot(c.at.x - p.at.x, c.at.y - p.at.y)).toBeLessThanOrEqual(p.id.startsWith("edge.") ? 2 : 1.75);
      }
    }
  });

  test("lanes swing wide enough of a band pocket that most have room for a lake a tile across", () => {
    for (const v of [city(6, 0), city(15, 300)]) {
      const ob = obstaclesOf(v);
      const band = allPockets(v).filter((p) => p.kind !== "grove" && !p.id.startsWith("edge."));
      const roomy = band.filter((p) => centreOf(p, ob).room >= 1.47);
      expect(roomy.length / band.length).toBeGreaterThanOrEqual(0.75);
    }
  });
});
