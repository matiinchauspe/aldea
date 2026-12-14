import { useEffect, useRef, useState, type MouseEvent } from "react";
import { t, type Lang } from "../../i18n";
import type { Apprentice, Village } from "../../model/village";
import { drawVillage, type Hit, type Size } from "./draw";

const EMPTY: Village = { workshops: [], apprentices: [], outskirts: { x: 0, y: 28 } };

interface Props {
  village: Village | undefined;
  lang: Lang;
  onSelect?(apprentice: Apprentice): void;
}

export function VillageCanvas({ village, lang, onSelect }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hits = useRef<Hit[]>([]);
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
    hits.current = drawVillage(ctx, village ?? EMPTY, size, {
      square: t(lang, "townSquare"),
      forge: t(lang, "forge"),
      outskirts: t(lang, "outskirts"),
    });
  }, [village, lang, size]);

  const select = (event: MouseEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    const hit = hits.current.findLast((h) => x >= h.left && x <= h.right && y >= h.top && y <= h.bottom);
    if (hit) onSelect?.(hit.apprentice);
  };

  return <canvas ref={ref} onClick={select} />;
}
