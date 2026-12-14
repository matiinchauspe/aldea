import { useEffect, useRef, useState, type PointerEvent } from "react";
import { t, type Lang } from "../../i18n";
import type { Apprentice, Village, Workshop } from "../../model/village";
import { clampCamera, fitCamera, panBy, zoomAt, type Camera, type Size } from "./camera";
import { hourOf, skyAt } from "./daylight";
import { GroundBake } from "./ground";
import { islandBounds, islandRadius, villageBounds } from "./layout";
import { pick } from "./pick";
import { drawVillage, type Picks } from "./scene";

const EMPTY: Village = { workshops: [], apprentices: [], outskirts: { x: 0, y: 28 } };

const DRAG_PX = 4;
const OPEN_STEP = 0.12;
/** The clock moves slowly; a repaint twice a minute keeps dusk on time. */
const CLOCK_MS = 30_000;
const WHEEL_STEP = 1.0015;

interface Props {
  village: Village | undefined;
  lang: Lang;
  onSelect?(apprentice: Apprentice): void;
  onSelectWorkshop?(workshop: Workshop | undefined): void;
}

interface Live {
  village: Village;
  hasVillage: boolean;
  lang: Lang;
  size: Size;
  camera: Camera | undefined;
  fitted: boolean;
  open: Map<string, number>;
  hover: string | undefined;
  selected: string | undefined;
  roofsOff: boolean;
  picks: Picks;
  frame: number;
}

/** Keys typed into the terminal, a field or anything editable must never toggle the roofs. */
function typing(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("input, textarea, select, [contenteditable], .xterm") !== null;
}

export function VillageCanvas({ village, lang, onSelect, onSelectWorkshop }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef<Live>({
    village: EMPTY,
    hasVillage: false,
    lang,
    size: { width: 0, height: 0 },
    camera: undefined,
    fitted: false,
    open: new Map(),
    hover: undefined,
    selected: undefined,
    roofsOff: false,
    picks: { people: [], buildings: [] },
    frame: 0,
  });
  const bake = useRef<GroundBake>(undefined);
  const callbacks = useRef({ onSelect, onSelectWorkshop });
  callbacks.current = { onSelect, onSelectWorkshop };
  const drag = useRef<{ x: number; y: number; moved: boolean } | undefined>(undefined);
  const [roofsOff, setRoofsOff] = useState(false);
  const request = useRef<() => void>(() => {});
  const toggleRoofs = useRef(() => {});
  toggleRoofs.current = () => {
    const state = live.current;
    state.roofsOff = !state.roofsOff;
    setRoofsOff(state.roofsOff);
    request.current();
  };

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const state = live.current;
    bake.current ??= new GroundBake(() => document.createElement("canvas"));

    const render = () => {
      state.frame = 0;
      const ctx = canvas.getContext("2d");
      const { size } = state;
      if (!ctx || size.width === 0 || ctx.isContextLost()) return;

      const dpr = window.devicePixelRatio || 1;
      const width = Math.round(size.width * dpr);
      const height = Math.round(size.height * dpr);
      // Assigning a size reallocates the backing store, so it only happens when the box really changed.
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      const { village: current } = state;
      if (!state.camera || (state.hasVillage && !state.fitted)) {
        state.camera = fitCamera(villageBounds(current), size);
        state.fitted = state.hasVillage;
      }

      let moving = false;
      for (const w of current.workshops) {
        const target = state.roofsOff || state.hover === w.project || state.selected === w.project ? 1 : 0;
        const from = state.open.get(w.project) ?? 0;
        const next = target > from ? Math.min(target, from + OPEN_STEP) : Math.max(target, from - OPEN_STEP);
        state.open.set(w.project, next);
        if (next !== target) moving = true;
      }

      const camera = state.camera;
      state.picks = drawVillage(
        ctx,
        current,
        { open: state.open, hover: state.hover, selected: state.selected },
        {
          size,
          dpr,
          camera,
          light: skyAt(hourOf(new Date())),
          bake: bake.current!,
          labels: {
            square: t(state.lang, "townSquare"),
            forge: t(state.lang, "forge"),
            outskirts: t(state.lang, "outskirts"),
            subtitle: t(state.lang, "villageSubtitle"),
            counts: `${current.apprentices.length} ${t(state.lang, "apprentices")} · ${current.workshops.length} ${t(state.lang, "workshops")}`,
          },
        },
      );
      if (moving) schedule();
    };
    const schedule = () => {
      if (state.frame === 0) state.frame = requestAnimationFrame(render);
    };
    request.current = schedule;

    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      state.size = { width: entry.contentRect.width, height: entry.contentRect.height };
      schedule();
    });
    observer.observe(canvas);

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!state.camera) return;
      const box = canvas.getBoundingClientRect();
      const zoomed = zoomAt(state.camera, WHEEL_STEP ** -event.deltaY, event.clientX - box.left, event.clientY - box.top, state.size);
      state.camera = clampCamera(zoomed, islandBounds(islandRadius(state.village)));
      schedule();
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });

    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
      if (event.key === "r" || event.key === "R") toggleRoofs.current();
      if (event.key === "Escape" && state.selected !== undefined) {
        state.selected = undefined;
        callbacks.current.onSelectWorkshop?.(undefined);
        schedule();
      }
    };
    window.addEventListener("keydown", onKey);

    // A lost 2D context clears the canvas; the next frame repaints it from the model.
    canvas.addEventListener("contextrestored", schedule);
    const clock = setInterval(schedule, CLOCK_MS);
    schedule();

    return () => {
      observer.disconnect();
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextrestored", schedule);
      window.removeEventListener("keydown", onKey);
      clearInterval(clock);
      cancelAnimationFrame(state.frame);
      state.frame = 0;
    };
  }, []);

  useEffect(() => {
    const state = live.current;
    state.village = village ?? EMPTY;
    state.hasVillage = village !== undefined;
    state.lang = lang;
    request.current();
  }, [village, lang]);

  const at = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const { people, buildings } = live.current.picks;
    return pick(event.clientX - box.left, event.clientY - box.top, people, buildings);
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, moved: false };
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    const state = live.current;
    const press = drag.current;
    if (press) {
      if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) < DRAG_PX) return;
      press.moved = true;
      if (state.camera) {
        const panned = panBy(state.camera, event.clientX - press.x, event.clientY - press.y);
        state.camera = clampCamera(panned, islandBounds(islandRadius(state.village)));
      }
      press.x = event.clientX;
      press.y = event.clientY;
      request.current();
      return;
    }
    const hit = at(event);
    event.currentTarget.style.cursor = hit ? "pointer" : "grab";
    const hover = hit?.kind === "workshop" ? hit.workshop.project : undefined;
    if (hover !== state.hover) {
      state.hover = hover;
      request.current();
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const press = drag.current;
    drag.current = undefined;
    if (!press || press.moved) return;
    const state = live.current;
    const hit = at(event);
    if (hit?.kind === "apprentice") {
      callbacks.current.onSelect?.(hit.apprentice);
      return;
    }
    const selected = hit?.kind === "workshop" ? hit.workshop.project : undefined;
    if (selected !== state.selected) {
      state.selected = selected;
      callbacks.current.onSelectWorkshop?.(hit?.kind === "workshop" ? hit.workshop : undefined);
      request.current();
    }
  };

  const onPointerLeave = () => {
    const state = live.current;
    if (state.hover !== undefined) {
      state.hover = undefined;
      request.current();
    }
  };

  return (
    <>
      <canvas
        ref={ref}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (drag.current = undefined)}
        onPointerLeave={onPointerLeave}
      />
      <button
        className="roofs"
        aria-pressed={roofsOff}
        onClick={() => toggleRoofs.current()}
      >
        {t(lang, roofsOff ? "roofsOn" : "roofsOff")} <kbd>R</kbd>
      </button>
    </>
  );
}
