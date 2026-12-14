import { useEffect, useRef, useState } from "react";
import { t, type Lang } from "../../i18n";
import type { Village } from "../../model/village";
import { drawVillage, type Size } from "./draw";

const EMPTY: Village = { workshops: [], apprentices: [], outskirts: { x: 0, y: 28 } };

export function VillageCanvas({ village, lang }: { village: Village | undefined; lang: Lang }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || size.width === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(size.width * dpr);
    canvas.height = Math.round(size.height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawVillage(ctx, village ?? EMPTY, size, {
      square: t(lang, "townSquare"),
      forge: t(lang, "forge"),
      outskirts: t(lang, "outskirts"),
    });
  }, [village, lang, size]);

  return <canvas ref={ref} />;
}
