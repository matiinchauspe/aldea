import type { Rect } from "./iso";

export const GROUND_PIXELS = { width: 3072, height: 1536 };
const MAX_SCALE = 1.4;

export interface GroundFrame {
  /** In iso pixels. */
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
}

export function groundFrame(bounds: Rect): GroundFrame {
  const bw = bounds.maxX - bounds.minX;
  const bh = bounds.maxY - bounds.minY;
  const scale = Math.min(GROUND_PIXELS.width / bw, GROUND_PIXELS.height / bh, MAX_SCALE);
  const width = GROUND_PIXELS.width / scale;
  const height = GROUND_PIXELS.height / scale;
  return { x: (bounds.minX + bounds.maxX) / 2 - width / 2, y: (bounds.minY + bounds.maxY) / 2 - height / 2, width, height, scale };
}

type Surface = Pick<HTMLCanvasElement, "width" | "height" | "getContext" | "addEventListener">;

/**
 * Holds the baked ground in a single canvas. Allocating a new multi-megapixel canvas per layout
 * change exhausted GPU memory in the prototype and lost the main context, so this one is created
 * once, never resized, and repainted in place.
 */
export class GroundBake<S extends Surface = HTMLCanvasElement> {
  private surface: S | undefined;
  private key: string | undefined;
  private stale = false;

  constructor(private readonly create: () => S) {}

  /**
   * Returns undefined while the context is lost, so the caller falls back to a plain fill rather
   * than draw a dead canvas.
   */
  ensure(key: string, paint: (ctx: CanvasRenderingContext2D) => void): S | undefined {
    const surface = (this.surface ??= this.open());
    const ctx = surface.getContext("2d");
    if (!ctx || ctx.isContextLost?.()) return undefined;
    if (this.key !== key || this.stale) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, surface.width, surface.height);
      paint(ctx);
      this.key = key;
      this.stale = false;
    }
    return surface;
  }

  private open(): S {
    const surface = this.create();
    surface.width = GROUND_PIXELS.width;
    surface.height = GROUND_PIXELS.height;
    surface.addEventListener("contextlost", (event) => event.preventDefault());
    surface.addEventListener("contextrestored", () => {
      this.stale = true;
    });
    return surface;
  }
}
