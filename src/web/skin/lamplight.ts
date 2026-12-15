import { iso } from "./iso";

export interface Lamplight {
  pool: { radius: number; alpha: number; squash: number };
  head: { z: number; radius: number; alpha: number };
}

export const HALO = 2.2;

export function lamplight(night: number): Lamplight {
  return {
    pool: { radius: 30 + night * 52, alpha: 0.34 * night, squash: 0.6 },
    head: { z: 38, radius: 34 + night * 26, alpha: 0.33 * night },
  };
}

/**
 * How much the lanterns' pools light one ground point, as the scene stacks them with the screen
 * blend. Each lantern's head glow is left out: it is drawn around the lamp, in the air above it.
 */
export function groundLightAt(posts: readonly { x: number; y: number }[], at: { x: number; y: number }, night: number, halo: number): number {
  const { pool } = lamplight(night);
  const [gx, gy] = iso(at.x, at.y);
  const fade = (alpha: number, d: number, r: number) => alpha * Math.max(0, 1 - d / r);
  let dark = 1;
  for (const post of posts) {
    const [px, py] = iso(post.x, post.y);
    const d = Math.hypot(gx - px, (gy - py) / pool.squash);
    dark *= (1 - fade(pool.alpha, d, pool.radius)) * (1 - fade(pool.alpha * halo, d, pool.radius * HALO));
  }
  return 1 - dark;
}
