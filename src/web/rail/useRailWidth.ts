import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { clampRail, loadRailWidth, RAIL_DEFAULT, saveRailWidth } from "./width";

const KEY_STEP = 24;

function storage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** The rail is flush with the window's right edge, so the pointer's distance from that edge is its width. */
export function useRailWidth() {
  const [wanted, setWanted] = useState(() => loadRailWidth(storage()) ?? RAIL_DEFAULT);
  const [whole, setWhole] = useState(() => window.innerWidth);
  const [dragging, setDragging] = useState(false);
  const width = clampRail(wanted, whole);
  const latest = useRef(width);
  latest.current = width;

  useEffect(() => {
    const onResize = () => setWhole(window.innerWidth);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const change = (next: number) => {
    latest.current = clampRail(next, window.innerWidth);
    setWanted(latest.current);
  };

  const grip = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
      setDragging(true);
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) change(window.innerWidth - event.clientX);
    },
    onPointerUp: () => {
      setDragging(false);
      saveRailWidth(storage(), latest.current);
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const direction = event.key === "ArrowLeft" ? 1 : event.key === "ArrowRight" ? -1 : 0;
      if (direction === 0) return;
      event.preventDefault();
      change(latest.current + direction * KEY_STEP);
      saveRailWidth(storage(), latest.current);
    },
  };

  return { width, dragging, grip };
}
