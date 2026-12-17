import { sitesInUse } from "../../model/pockets";
import type { Village } from "../../model/village";

const keys = new WeakMap<Village, string>();

/** The server sends a fresh village on every update, so layout caches key on this. It includes the in-use extra sites, which exist only while an apprentice works them. */
export function layoutKey(v: Village): string {
  let key = keys.get(v);
  if (key === undefined) {
    const worked = (v.apprentices ?? []).flatMap((a) => (a.work ? [a.work.site] : []));
    key = `${v.world}|${v.outskirts.x},${v.outskirts.y}|${v.workshops.map((w) => `${w.project},${w.plot.x},${w.plot.y},${w.tier},${w.building},${w.inForge}`).join(";")}|${sitesInUse(v.world, worked).map((p) => p.id).join(",")}`;
    keys.set(v, key);
  }
  return key;
}

export function byLayout<T>(build: (v: Village) => T): (v: Village) => T {
  const seen = new WeakMap<Village, T>();
  let last: { key: string; value: T } | undefined;
  return (v) => {
    if (seen.has(v)) return seen.get(v)!;
    const key = layoutKey(v);
    if (last?.key !== key) last = { key, value: build(v) };
    seen.set(v, last.value);
    return last.value;
  };
}
