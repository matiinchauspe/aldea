import { overflowFor, pocketsFor, type Pocket } from "../../model/pockets";
import type { Village } from "../../model/village";
import { footprintOf, FORGE_BODY, FORGE_YARD, islandRadius, OUTSKIRTS_HALF, SQUARE_HALF } from "./layout";
import { roadsOf, type Spot } from "./roads";

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Trails are left out: each one ends at its own site, and is trimmed at the shore instead. */
const ROAD_PAD = { avenue: 0.7, lane: 0.38, footpath: 0.3 };
const BUILDING_PAD = 0.3;
const SEARCH_STEP = 0.25;
const SEARCH = { band: 1.5, overflow: 2 };

export interface Obstacles {
  segments: [Spot, Spot, number][];
  boxes: Box[];
  island: number;
  pockets: Pocket[];
}

export function obstaclesOf(village: Village): Obstacles {
  const net = roadsOf(village);
  const segments: [Spot, Spot, number][] = [];
  const line = (l: readonly Spot[], pad: number) => {
    for (let i = 1; i < l.length; i++) segments.push([l[i - 1]!, l[i]!, pad]);
  };
  line(net.avenue, ROAD_PAD.avenue);
  for (const l of net.lanes) line(l, ROAD_PAD.lane);
  for (const [a, b] of net.footpaths) line([a, b], ROAD_PAD.footpath);
  const boxes: Box[] = [{ x0: -SQUARE_HALF - 2, y0: -SQUARE_HALF - 2, x1: SQUARE_HALF + 2, y1: SQUARE_HALF + 2 }];
  for (const w of village.workshops) {
    if (w.inForge) continue;
    const f = footprintOf(w);
    boxes.push({ x0: f.x - BUILDING_PAD, y0: f.y - BUILDING_PAD, x1: f.x + f.w + BUILDING_PAD, y1: f.y + f.d + BUILDING_PAD });
  }
  const o = village.outskirts;
  boxes.push({ x0: o.x - OUTSKIRTS_HALF - 1, y0: o.y - OUTSKIRTS_HALF - 1, x1: o.x + OUTSKIRTS_HALF + 1, y1: o.y + OUTSKIRTS_HALF + 1 });
  if (village.workshops.some((w) => w.inForge)) {
    boxes.push({ x0: FORGE_BODY.x, y0: FORGE_BODY.y, x1: FORGE_BODY.x + FORGE_BODY.w, y1: FORGE_BODY.y + FORGE_BODY.d });
    boxes.push({ x0: FORGE_YARD.x0 - 1, y0: FORGE_YARD.y0 - 1, x1: FORGE_YARD.x1 + 1, y1: FORGE_YARD.y1 + 1 });
  }
  return { segments, boxes, island: islandRadius(village), pockets: allPockets(village) };
}

export const allPockets = (village: Village): Pocket[] => [
  ...pocketsFor(village.rings),
  overflowFor("grove", village.rings),
  overflowFor("outcrop", village.rings),
  overflowFor("pond", village.rings),
];

export function segmentGap(p: Spot, a: Spot, b: Spot): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

/** Negative inside the box, so a centre inside a building never wins the search. */
export function boxGap(p: Spot, b: Box): number {
  const dx = Math.max(b.x0 - p.x, 0, p.x - b.x1);
  const dy = Math.max(b.y0 - p.y, 0, p.y - b.y1);
  if (dx === 0 && dy === 0) return -Math.min(p.x - b.x0, b.x1 - p.x, p.y - b.y0, b.y1 - p.y);
  return Math.hypot(dx, dy);
}

/** The radius of the clear disc around `p`; a site shares the gap to a neighbouring pocket half and half. */
export function roomAt(p: Spot, obstacles: Obstacles, self: Pocket): number {
  let room = obstacles.island - Math.max(Math.abs(p.x), Math.abs(p.y)) - 1;
  for (const b of obstacles.boxes) room = Math.min(room, boxGap(p, b));
  for (const q of obstacles.pockets) {
    if (q.id !== self.id) room = Math.min(room, Math.hypot(q.at.x - p.x, q.at.y - p.y) / 2);
  }
  for (const [a, b, pad] of obstacles.segments) {
    if (Math.abs(a.x - p.x) > room + pad + 4 && Math.abs(b.x - p.x) > room + pad + 4 && Math.sign(a.x - p.x) === Math.sign(b.x - p.x)) continue;
    if (Math.abs(a.y - p.y) > room + pad + 4 && Math.abs(b.y - p.y) > room + pad + 4 && Math.sign(a.y - p.y) === Math.sign(b.y - p.y)) continue;
    room = Math.min(room, segmentGap(p, a, b) - pad);
  }
  return room;
}

/** The roomiest point near the pocket, nearer winning a tie so a site never drifts for nothing. */
export function centreOf(pocket: Pocket, obstacles: Obstacles): { at: Spot; room: number } {
  const reach = pocket.id.startsWith("edge.") ? SEARCH.overflow : SEARCH.band;
  let best = { at: pocket.at, room: roomAt(pocket.at, obstacles, pocket) };
  const n = Math.round(reach / SEARCH_STEP);
  for (let i = -n; i <= n; i++) {
    for (let j = -n; j <= n; j++) {
      if (Math.hypot(i, j) > n || (i === 0 && j === 0)) continue;
      const at = { x: pocket.at.x + i * SEARCH_STEP, y: pocket.at.y + j * SEARCH_STEP };
      const room = roomAt(at, obstacles, pocket);
      if (room > best.room + 1e-6) best = { at, room };
    }
  }
  return best;
}
