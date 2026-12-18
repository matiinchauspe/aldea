import { describe, expect, spyOn, test } from "bun:test";
import { board } from "../../model/fixtures";
import { buildVillage } from "../../model/village";
import * as ambient from "./ambient";
import * as buildings from "./buildings";
import * as clouds from "./clouds";
import * as marks from "./marks";
import * as plaza from "./plaza";
import * as smoke from "./smoke";
import { CloudLayer } from "./clouds";
import { skyAt } from "./daylight";
import { GroundBake } from "./ground";
import { BADGE_AT } from "./clusters";
import { arrange, overlap, RANK } from "./declutter";
import { drawVillage, type Labels } from "./scene";
import type { Plates } from "../usePlates";
import { toScreen } from "./camera";
import { iso } from "./iso";
import { footprintOf } from "./layout";
import { kindOfSite } from "../../model/pockets";

type Matrix = [number, number, number, number, number, number];

interface Op {
  name: string;
  scale: number;
  text?: string;
  blend?: unknown;
  font?: string;
  at?: [number, number];
}

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

const DRAWS = new Set(["fill", "stroke", "fillRect", "strokeRect", "drawImage", "fillText", "strokeText"]);

function recorder() {
  const ops: Op[] = [];
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  const props: Record<string | symbol, unknown> = {};
  const gradient = { addColorStop() {} };
  const methods: Record<string, (...args: never[]) => unknown> = {
    save: () => void stack.push(m),
    restore: () => void (m = stack.pop() ?? m),
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) => void (m = [a, b, c, d, e, f]),
    translate: (x: number, y: number) => void (m = multiply(m, [1, 0, 0, 1, x, y])),
    scale: (x: number, y: number) => void (m = multiply(m, [x, 0, 0, y, 0, 0])),
    rotate: (r: number) => void (m = multiply(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0])),
    getTransform: () => ({ a: m[0], b: m[1], c: m[2], d: m[3], e: m[4], f: m[5] }),
    measureText: (text: string) => ({ width: text.length * 6 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    isContextLost: () => false,
  };
  const ctx = new Proxy(props, {
    get(target, key) {
      if (typeof key === "string" && key in methods) return methods[key];
      if (typeof key === "string" && DRAWS.has(key)) {
        return (...args: unknown[]) => {
          const text = key.endsWith("Text");
          const [x, y] = [Number(args[1]), Number(args[2])];
          ops.push({
            name: key,
            scale: Math.hypot(m[0], m[1]),
            text: text ? String(args[0]) : undefined,
            blend: target.globalCompositeOperation,
            font: text ? String(target.font) : undefined,
            at: text ? [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] : undefined,
          });
        };
      }
      if (key in target) return target[key];
      return () => {};
    },
    set(target, key, value) {
      target[key] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops };
}

const labels: Labels = {
  tiers: { cabin: "Cabin", house: "House", hall: "Hall" },
  square: "Town Square",
  forge: "The Forge",
  market: "Market",
  outskirts: "Outskirts",
  subtitle: "Workshop village",
  agent: { since: (time) => `since ${time}`, waiting: (minutes) => `waiting ${minutes} min` },
  counts: "5 agents · 3 workshops",
  grove: "Grove",
  quarry: "Quarry",
  gold: "Gold mine",
  lake: "Lake",
  hunting: "Hunting ground",
  road: "Road",
};

const village = buildVillage(board);
const DPR = 2;
const names = new Set([labels.square, labels.market, labels.outskirts, ...village.workshops.map((w) => w.name), "01"]);

function draw(zoom: number, hour = 12, from: typeof village = village, plates?: Plates) {
  return drawAt({ x: 0, y: 0, zoom }, hour, from, plates);
}

function drawAt(camera: { x: number; y: number; zoom: number }, hour: number, from: typeof village, plates?: Plates) {
  const { ctx, ops } = recorder();
  const bake = new GroundBake(() => ({ width: 0, height: 0, getContext: () => null, addEventListener() {} }) as unknown as HTMLCanvasElement);
  const picks = drawVillage(ctx, from, { open: new Map(), now: Date.parse("2026-12-14T12:00:00Z"), plates }, {
    size: { width: 1440, height: 900 },
    dpr: DPR,
    camera,
    light: skyAt(hour),
    bake,
    clouds: new CloudLayer(() => ({ width: 0, height: 0, getContext: () => null, addEventListener() {} }) as unknown as HTMLCanvasElement),
    labels,
  });
  return { ops, picks };
}

describe("cloud bodies sit above the world, under the labels", () => {
  test("every building and person is painted before them, and every label and plate after", () => {
    const order: string[] = [];
    const real = buildings.drawBuilding;
    const bodies = spyOn(clouds, "drawCloudBodies").mockImplementation((ctx) => (order.push("clouds"), ctx.fillText("CLOUDS", 0, 0)));
    const building = spyOn(buildings, "drawBuilding").mockImplementation((...args: Parameters<typeof real>) => (order.push("building"), real(...args)));
    let ops: Op[];
    try {
      ops = draw(0.78).ops;
    } finally {
      bodies.mockRestore();
      building.mockRestore();
    }
    expect(order).toContain("building");
    expect(order.at(-1)).toBe("clouds");
    const veil = ops.findIndex((op) => op.text === "CLOUDS");
    const firstLabel = ops.findIndex((op) => op.text !== undefined && names.has(op.text));
    expect(veil).toBeGreaterThan(0);
    expect(firstLabel).toBeGreaterThan(veil);
    for (const op of ops.slice(veil + 1)) expect(op.scale).toBeCloseTo(DPR);
  });

  test("they are lit by the low sun, not dimmed by the village's dusk tint, which paints before them", () => {
    const bodies = spyOn(clouds, "drawCloudBodies").mockImplementation((ctx) => ctx.fillText("CLOUDS", 0, 0));
    let ops: Op[];
    try {
      ops = draw(0.78, 18.6).ops;
    } finally {
      bodies.mockRestore();
    }
    const veil = ops.findIndex((op) => op.text === "CLOUDS");
    const tint = ops.findIndex((op) => op.blend === "multiply");
    expect(tint).toBeGreaterThan(0);
    expect(veil).toBeGreaterThan(tint);
    expect(ops.slice(veil + 1).some((op) => op.blend === "multiply")).toBe(false);
  });
});

describe("labels sit on the screen, not in the world", () => {
  for (const zoom of [0.35, 0.78, 1.6, 2.8]) {
    test(`at zoom ${zoom} every plate, tag and place label is drawn at one screen size`, () => {
      const drawn = draw(zoom).ops.filter((op) => op.text !== undefined && names.has(op.text));
      expect(drawn.map((op) => op.text)).toContain(labels.square);
      for (const op of drawn) expect(op.scale).toBeCloseTo(DPR);
    });

    test(`at zoom ${zoom} nothing in the world draws after the first label`, () => {
      const { ops } = draw(zoom, 23);
      const first = ops.findIndex((op) => op.text !== undefined && names.has(op.text));
      expect(first).toBeGreaterThan(0);
      for (const op of ops.slice(first)) expect(op.scale).toBeCloseTo(DPR);
    });
  }
});

describe("ambient life allocates nothing per frame", () => {
  test("drawing at different times never asks for another canvas", () => {
    let made = 0;
    const canvas = () => {
      made++;
      return { width: 0, height: 0, getContext: () => recorder().ctx, addEventListener() {} } as unknown as HTMLCanvasElement;
    };
    const bake = new GroundBake(canvas);
    const layer = new CloudLayer(canvas);
    for (const now of [0, 4000, 9000, 70000]) {
      const { ctx } = recorder();
      drawVillage(ctx, village, { open: new Map(), now }, { size: { width: 1440, height: 900 }, dpr: DPR, camera: { x: 0, y: 0, zoom: 1 }, light: skyAt(12), bake, clouds: layer, labels });
    }
    expect(made).toBeLessThanOrEqual(2);
  });
});

describe("under reduced motion ambient life holds one frozen time", () => {
  const clocks = (now: number) => {
    const spies = {
      shadows: [spyOn(clouds, "drawCloudShadows"), 2],
      bodies: [spyOn(clouds, "drawCloudBodies"), 3],
      birds: [spyOn(ambient, "drawBirds"), 2],
      critters: [spyOn(ambient, "critterProps"), 1],
      butterflies: [spyOn(ambient, "drawButterflies"), 2],
      smoke: [spyOn(smoke, "drawSmoke"), 2],
      plaza: [spyOn(plaza, "plazaProps"), 0],
    } as const;
    const bake = new GroundBake(() => ({ width: 0, height: 0, getContext: () => null, addEventListener() {} }) as unknown as HTMLCanvasElement);
    const layer = new CloudLayer(() => ({ width: 0, height: 0, getContext: () => null, addEventListener() {} }) as unknown as HTMLCanvasElement);
    try {
      drawVillage(recorder().ctx, village, { open: new Map(), now, still: true }, { size: { width: 1440, height: 900 }, dpr: DPR, camera: { x: 0, y: 0, zoom: 1.6 }, light: skyAt(12), bake, clouds: layer, labels });
      return Object.fromEntries(Object.entries(spies).map(([name, [spy, arg]]) => [name, spy.mock.calls.map((call) => (call as unknown[])[arg])]));
    } finally {
      for (const [spy] of Object.values(spies)) spy.mockRestore();
    }
  };

  test("two repaints a minute apart hand every ambient drawer the same time", () => {
    const first = clocks(Date.parse("2026-12-14T12:00:00Z"));
    for (const calls of Object.values(first)) expect(calls.length).toBeGreaterThan(0);
    expect(clocks(Date.parse("2026-12-14T12:01:07Z"))).toEqual(first);
  });
});

describe("ambient life thins out at far zoom", () => {
  const calls = (zoom: number) => {
    const spies = (["drawBirds", "critterProps", "pierProps"] as const).map((name) => spyOn(ambient, name));
    draw(zoom);
    const counts = spies.map((spy) => spy.mock.calls.length);
    spies.forEach((spy) => spy.mockRestore());
    return counts;
  };

  test("birds, critters and piers are skipped when zoomed out", () => {
    expect(calls(0.2)).toEqual([0, 0, 0]);
  });

  test("they are all drawn when zoomed in", () => {
    for (const count of calls(1.6)) expect(count).toBeGreaterThan(0);
  });
});

describe("plates never stack", () => {
  const waitingBoard = {
    ...board,
    sessions: board.sessions.map((s) => (s.id === "s-yunque-1" ? { ...s, turnWait: { since: "2026-12-14T11:00:00.000Z" } } : s)),
  };
  const waiting = buildVillage(waitingBoard);

  for (const zoom of [0.35, 0.78, 1.6, 2.8]) {
    test(`at zoom ${zoom} no two drawn plates overlap`, () => {
      for (const from of [village, waiting]) {
        const { plates } = draw(zoom, 12, from).picks;
        for (let i = 0; i < plates.length; i++) for (let j = i + 1; j < plates.length; j++) expect(overlap(plates[i]!, plates[j]!)).toBe(false);
      }
    });
  }

  test("a waiting apprentice's plate is among the drawn ones", () => {
    const { plates } = draw(1.6, 12, waiting).picks;
    const without = draw(1.6, 12).picks.plates;
    expect(plates.length).toBeGreaterThanOrEqual(without.length);
  });
});

describe("workshop plates and place captions", () => {
  const SIZE = { width: 1440, height: 900 };
  const texts = (ops: Op[]) => ops.filter((op) => op.name === "fillText").map((op) => op.text!);

  for (const zoom of [0.35, 0.78, 1.6]) {
    test(`at zoom ${zoom} a workshop plate hangs below its front ground corner, clear of the roof`, () => {
      const { ops } = draw(zoom);
      const shops = village.workshops.filter((w) => !w.inForge);
      expect(shops.length).toBeGreaterThan(0);
      for (const shop of shops) {
        const f = footprintOf(shop);
        const [, cornerY] = toScreen({ x: 0, y: 0, zoom }, iso(f.x + f.w, f.y + f.d), SIZE);
        const title = ops.find((op) => op.name === "fillText" && (op.text === shop.name || op.text!.startsWith(`${shop.name} · `)));
        if (!title) continue;
        expect(title.at![1] / DPR).toBeGreaterThan(cornerY);
      }
    });
  }

  for (const zoom of [0.35, 0.78]) {
    test(`at zoom ${zoom} a plate prints no source and no tribe, and a calm workshop shows its name alone`, () => {
      const plates: Plates = { yunque: { sources: ["linear:RES", "artifacts:yunque"], pulls: [] }, tenaza: { pulls: [] } };
      const drawn = texts(draw(zoom, 12, village, plates).ops);
      expect(drawn.some((t) => /linear:RES|artifacts|\.yun|\/Users|tribe of/.test(t))).toBe(false);
      expect(drawn).toContain("yunque");
    });
  }

  for (const zoom of [0.35, 0.78]) {
    test(`at zoom ${zoom} a workshop with a ready PR or failing checks keeps its plate and its marks`, () => {
      const plates: Plates = {
        yunque: { pulls: [{ number: 3, checks: "pass", draft: false }] },
        tenaza: { pulls: [{ number: 9, checks: "fail", draft: false }] },
      };
      const drawn = texts(draw(zoom, 12, village, plates).ops);
      expect(drawn).toEqual(expect.arrayContaining(["yunque", "PR ✓", "tenaza", "PR ✕"]));
    });
  }

  test("a marked plate is placed even where a calm one would be dropped for overlap", () => {
    const box = { left: 0, top: 0, width: 100, height: 20 };
    const draws: string[] = [];
    const plate = (rank: number, name: string) => ({ rank, box, slides: false, draw: () => void draws.push(name) });
    const placed = arrange([plate(RANK.workshop, "calm"), plate(RANK.marked, "marked"), plate(RANK.marked, "also marked")]);
    expect(placed.map((p) => p.plate.rank)).toEqual([RANK.marked, RANK.marked]);
  });

  test("place names are italic captions lettered on the ground, with a halo instead of a pill", () => {
    const { ops } = draw(0.78);
    for (const name of [labels.square, labels.market]) {
      const fill = ops.find((op) => op.name === "fillText" && op.text === name);
      expect(fill?.font).toMatch(/italic/);
      expect(ops.some((op) => op.name === "strokeText" && op.text === name)).toBe(true);
    }
  });
});

describe("sixty projects and a hundred and twenty agents", () => {
  const TOOLS: [string, string | undefined][] = [["Read", undefined], ["Bash", "bun test"], ["WebFetch", undefined], ["Edit", undefined], ["Bash", "git status"], ["Agent", undefined]];
  const crowded = buildVillage({
    sessions: Array.from({ length: 120 }, (_, i) => {
      const [name, command] = TOOLS[i % TOOLS.length]!;
      return {
        id: `s-${String(i).padStart(3, "0")}`,
        project: `p${i % 60}`,
        ticket: `T-${i}`,
        role: "sesión",
        lastTool: { name, ts: "2026-12-14T12:00:00.000Z" },
        ...(command && { lastSignal: { kind: "shell" as const, tool: "Bash", command } }),
        ...(i % 7 === 3 && { turnWait: { since: "2026-12-14T11:00:00.000Z" } }),
      };
    }),
  });
  const badgesIn = (ops: Op[]) => ops.filter((op) => op.name === "fillText" && /^[^·]+ · \d+$/.test(op.text!)).map((op) => op.text!);
  const views = [-400, 0, 400].flatMap((x) => [-400, 0, 400].map((y) => [x, y] as const));
  const view = (zoom: number, hour: number, [x, y]: readonly [number, number]) => drawAt({ x, y, zoom }, hour, crowded);

  for (const hour of [12, 22]) {
    for (const zoom of [0.35, 0.5, 0.78, 1.6]) {
      test(`at ${hour}h and zoom ${zoom} no plate or badge overlaps another, wherever the camera looks`, () => {
        for (const at of views) {
          const { plates } = view(zoom, hour, at).picks;
          for (let i = 0; i < plates.length; i++) for (let j = i + 1; j < plates.length; j++) expect(overlap(plates[i]!, plates[j]!)).toBe(false);
        }
      });
    }

    test(`at ${hour}h and zoom 0.35 the site badges are few, and each crowd it counts is at or past its site's rule`, () => {
      let seen = 0;
      for (const at of views) {
        const { ops, picks } = view(0.35, hour, at);
        const badges = badgesIn(ops);
        seen += badges.length;
        expect(badges.length).toBeLessThanOrEqual(18);
        for (const { target } of picks.plates) {
          if (target?.kind !== "cluster" || target.label.startsWith(labels.road)) continue;
          const sites = new Set(target.ids.map((id) => crowded.apprentices.find((a) => a.id === id)?.work?.site));
          const [site] = sites;
          if (sites.size !== 1 || site === undefined || kindOfSite(site) === undefined) continue;
          expect(target.ids.length).toBeGreaterThanOrEqual(BADGE_AT[kindOfSite(site)!]);
        }
      }
      expect(seen).toBeGreaterThan(0);
    });
  }
});

describe("a workshop's flag", () => {
  const flagsAt = (open: number) => {
    const shop = village.workshops.find((w) => !w.inForge)!;
    const spy = spyOn(marks, "drawMarks");
    try {
      const bake = new GroundBake(() => ({ width: 0, height: 0, getContext: () => null, addEventListener() {} }) as unknown as HTMLCanvasElement);
      const layer = new CloudLayer(() => ({ width: 0, height: 0, getContext: () => null, addEventListener() {} }) as unknown as HTMLCanvasElement);
      drawVillage(recorder().ctx, village, { open: new Map([[shop.project, open]]), now: Date.parse("2026-12-14T12:00:00Z") }, { size: { width: 1440, height: 900 }, dpr: DPR, camera: { x: 0, y: 0, zoom: 0.5 }, light: skyAt(12), bake, clouds: layer, labels });
      const [, drawn] = spy.mock.calls[0]!;
      return { flags: drawn.filter((m) => m.kind === "flag"), depth: buildings.buildingDepth(shop) };
    } finally {
      spy.mockRestore();
    }
  };

  test("fades as its roof opens and is gone once the roof is", () => {
    const shut = flagsAt(0);
    const half = flagsAt(0.5);
    const open = flagsAt(1);
    expect(half.flags.length).toBe(shut.flags.length);
    expect(half.flags.find((m) => m.depth === half.depth)!.alpha).toBeCloseTo(0.5);
    expect(open.flags.length).toBe(shut.flags.length - 1);
  });
});
