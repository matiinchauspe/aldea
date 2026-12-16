import { MARKET_BODY, marketBox, type Market } from "../../model/pockets";
import { ellipse, fp, solid } from "./buildings";
import { drawFigure } from "./figure";
import { sacks, stall } from "./goods";
import { iso, type Pt } from "./iso";
import { lookOf } from "./look";
import { poseOf } from "./pose";
import { cart, crate, type Foot, type Prop } from "./props";

type Ctx = CanvasRenderingContext2D;

const STRIPES = ["#c0392b", "#2f6fa8", "#d9a23a"];
const STALL_W = 1.0;
const STALL_D = 0.9;

const around = (x: number, y: number, r: number): Foot => ({ x0: x - r, y0: y - r, x1: x + r, y1: y + r });

function piece(foot: Foot, draw: (ctx: Ctx) => void, reach = 0.4, half = 8): Prop {
  const x = (foot.x0 + foot.x1) / 2;
  const y = (foot.y0 + foot.y1) / 2;
  return { depth: x + y, draw, foot, cast: { kind: "blob", x, y, reach, half } };
}

function drawGround(ctx: Ctx, m: Market) {
  const b = marketBox(m, 0.3);
  const corners: Pt[] = [iso(b.x0, b.y0), iso(b.x1, b.y0), iso(b.x1, b.y1), iso(b.x0, b.y1)];
  fp(ctx, corners, "rgba(150,118,78,.45)");
}

function drawSign(ctx: Ctx, x: number, y: number) {
  solid(ctx, x - 0.04, y - 0.04, 0, 0.08, 0.08, 34, "#6b4a2a");
  const [px, py] = iso(x, y);
  ctx.fillStyle = "#8a6238";
  ctx.fillRect(px - 9, py - 40, 18, 11);
  ctx.strokeStyle = "#4a3018";
  ctx.lineWidth = 1;
  ctx.strokeRect(px - 9, py - 40, 18, 11);
  ellipse(ctx, px, py - 34.5, 3.2, 3.2, "#f0c040");
}

/** Drawn live, piece by piece, so nothing is cached per layout and each piece sorts with the people around it. */
export function marketProps(markets: readonly Market[], now: number, shown: (m: Market) => boolean): Prop[] {
  const seconds = now / 1000;
  const out: Prop[] = [];
  for (const m of markets) {
    if (!shown(m)) continue;
    const { x, y } = m.at;
    const back = y - MARKET_BODY.d / 2;
    out.push({ depth: x + y - MARKET_BODY.d - 2, draw: (ctx) => drawGround(ctx, m) });
    STRIPES.forEach((stripe, i) => {
      const sx = x - MARKET_BODY.w / 2 + 0.1 + i * (STALL_W + 0.1);
      out.push(piece({ x0: sx, y0: back, x1: sx + STALL_W, y1: back + STALL_D }, (ctx) => stall(ctx, sx, back, STALL_W, STALL_D, stripe, true), 0.9, 20));
    });
    const seller = { x: x + 0.15, y: back + STALL_D + 0.2 };
    out.push(
      piece(around(seller.x, seller.y, 0.2), (ctx) =>
        drawFigure(ctx, iso(seller.x, seller.y), { look: lookOf(`${m.id}-seller`), color: STRIPES[1]!, pose: poseOf({ kind: "stand" }, seconds, 0, 0.3), dir: "front", clock: seconds }),
      ),
    );
    const crates = { x: x - 1.35, y: y + 0.65 };
    out.push(
      piece(around(crates.x, crates.y, 0.35), (ctx) => {
        crate(ctx, crates.x - 0.1, crates.y);
        crate(ctx, crates.x + 0.15, crates.y + 0.05);
        crate(ctx, crates.x, crates.y, 12);
      }),
    );
    const sacksAt = { x: x - 0.45, y: y + 0.75 };
    out.push(piece(around(sacksAt.x, sacksAt.y, 0.3), (ctx) => sacks(ctx, sacksAt.x, sacksAt.y)));
    const cartAt = { x: x + 1.15, y: y + 0.6 };
    out.push(piece(around(cartAt.x, cartAt.y, 0.45), (ctx) => cart(ctx, cartAt.x, cartAt.y), 0.6, 14));
    const sign = { x: x + MARKET_BODY.w / 2 - 0.1, y: back + 0.1 };
    out.push(piece(around(sign.x, sign.y, 0.1), (ctx) => drawSign(ctx, sign.x, sign.y), 0.3, 3));
  }
  return out;
}
