import { useEffect, useRef, useState, type PointerEvent } from "react";
import { t, type Lang } from "../../i18n";
import type { Apprentice, Tier, Village, Workshop } from "../../model/village";
import { clampCamera, fitCamera, framed, minZoom, openingCamera, panBy, zoomAt, type Camera, type Cover, type Size } from "./camera";
import { hourOf, lanternsLit, skyAt } from "./daylight";
import { CloudLayer } from "./clouds";
import { GroundBake } from "./ground";
import { apprenticeSpots, footprintOf, FORGE_BODY, grownRadius, islandBounds, islandRadius, rimPoint, workshopSpot } from "./layout";
import { colorOf } from "./buildings";
import { TRIBELESS } from "./colors";
import { iso, type Pt } from "./iso";
import { ownerOf } from "./owner";
import { destinationOf, routeOf } from "./sites";
import { advanceWalks, pruneWalks, REST, walkAt, type Seen, type Spot, type WalkState } from "./walks";
import { carriedAt } from "./carry";
import { treesOf } from "./terrain";
import { hovered, pick, reselect } from "./pick";
import { easeOpen, opensFor } from "./roofs";
import { stateOf } from "../../model/states";
import type { SessionState } from "../../model/sessionstate";
import { drawVillage, type Picks } from "./scene";
import { levelUps, tiersOf } from "./levelup";
import { gapOf, paceOf } from "./frames";
import { flightAt, startFlight, type Flight } from "./flight";
import { ARROW_R } from "./plates";
import { insetsFor, type Rect } from "./edge";
import type { Box } from "./declutter";
import type { Plates } from "../usePlates";
import { hoveredAt, tipOf, type Hovered } from "./tooltip";
import { HoverTip } from "../chrome/HoverTip";

const EMPTY: Village = { workshops: [], apprentices: [], outskirts: { x: 0, y: 28 }, world: 1 };

const DRAG_PX = 4;

/** What the page lays over the canvas, which an edge arrow must stay clear of. */
const CHROME = ".activity-feed, .activity-log, .key-hints, .shortcut-sheet, .scrub, .zoom, .rail";

function chromeOver(canvas: HTMLCanvasElement): Rect[] {
  const box = canvas.getBoundingClientRect();
  const found = canvas.closest(".stage")?.querySelectorAll(CHROME) ?? [];
  return Array.from(found, (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left - box.left, top: r.top - box.top, right: r.right - box.left, bottom: r.bottom - box.top };
  });
}
/** Read from CSS sizes, not boxes: a click flies before React has rendered the rail it opens. */
function coverOf(canvas: HTMLCanvasElement, railOpen: boolean): Cover {
  const stage = canvas.closest(".stage");
  if (!stage || !railOpen) return { right: 0 };
  const width = Number.parseFloat(getComputedStyle(stage).getPropertyValue("--rail-width")) || 0;
  return { right: Math.min(width, stage.getBoundingClientRect().width) };
}

const stageFlag = (canvas: HTMLCanvasElement, name: string) => canvas.closest(".stage")?.getAttribute(name) === "true";

/** The clock moves slowly; a repaint twice a minute keeps dusk on time. */
const CLOCK_MS = 30_000;
const WHEEL_STEP = 1.0015;
const ZOOM_STEP = 1.25;
const OPENING_AT: [number, number] = [60, -10];
/** Close enough that the crowd splits back into nameplates. */
const CLUSTER_ZOOM = 1.05;

interface Props {
  village: Village | undefined;
  plates?: Plates;
  lang: Lang;
  roofsOff?: boolean;
  hour?: number;
  onSelect?(apprentice: Apprentice): void;
  selected?: string;
  /** The apprentice whose panel is open, so its workshop stays marked once the pointer leaves. */
  selectedApprentice?: string;
  onSelectWorkshop?(workshop: Workshop | undefined, via?: "forge"): void;
  onSelectOutskirts?(): void;
  /** The Forge's own view is open in the rail, which opens its roof on every station. */
  forgeOpen?: boolean;
  onSelectForge?(): void;
  /** `seq` changes on every jump, so asking for the same target twice still re-centres. */
  focus?: { id: string; seq: number } | { project: string; seq: number };
}

interface Live {
  village: Village;
  plates: Plates;
  hasVillage: boolean;
  lang: Lang;
  size: Size;
  camera: Camera | undefined;
  fitted: boolean;
  open: Map<string, number>;
  hover: string | undefined;
  hoverApprentice: string | undefined;
  hoverEntrance: boolean;
  /** Where the pointer rests over the canvas; undefined while it is away or dragging. */
  pointer: { x: number; y: number } | undefined;
  hovered: Hovered | undefined;
  selected: string | undefined;
  selectedApprentice: string | undefined;
  forgeOpen: boolean;
  roofsOff: boolean;
  hour: number | undefined;
  picks: Picks;
  frame: number;
  ambient: ReturnType<typeof setTimeout> | undefined;
  /** Unset while no roof moves, so a roof that starts after an idle spell starts from rest. */
  eased: number | undefined;
  walking: WalkState;
  spots: Map<string, { x: number; y: number }>;
  /** Kept across villages: a stall comes with the clock, not with a new village. */
  states: Map<string, SessionState>;
  flight: Flight | undefined;
  reduced: boolean;
  shown: { radius: number; at: number } | undefined;
  /** The tiers of the last village, so the next one can tell which workshop grew. */
  tiers: Map<string, Tier> | undefined;
  grown: Map<string, number>;
}

/** Keys typed into the terminal, a field or anything editable must never reach the map's shortcuts. */
export function typing(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest("input, textarea, select, [contenteditable], .xterm") !== null;
}

const keyOf = (h: Hovered | undefined) =>
  h === undefined ? "" : h.kind === "apprentice" ? `a:${h.id}` : h.kind === "workshop" ? `w:${h.project}` : h.kind === "cluster" ? `c:${h.ids.join(",")}` : h.kind;

function settleApprentices(state: Live, village: Village, now: number) {
  const spots = apprenticeSpots(village);
  const workshops = new Map(village.workshops.map((w) => [w.project, w] as const));
  const clock = new Date(now);
  const seen = state.walking.seen;
  let planted: readonly Spot[] | undefined;
  const trees = () => (planted ??= treesOf(village));
  const taken = village.apprentices.flatMap((a) => {
    const was = seen?.get(a.id);
    return was?.dest === REST && stateOf(a, village, clock) === "stalled" ? [was.at] : [];
  });
  const next = new Map<string, Seen>();
  state.spots = new Map();
  state.states = new Map();
  for (const apprentice of village.apprentices) {
    state.states.set(apprentice.id, stateOf(apprentice, village, clock));
    const standing = spots.get(apprentice.id);
    if (!standing) continue;
    const workshop = workshops.get(apprentice.project);
    const was = seen?.get(apprentice.id);
    const walk = state.walking.walks.get(apprentice.id);
    const here = walk && !walk.leaving ? walkAt(walk, now).at : (carriedAt(village, apprentice, apprentice.place === "workshop" ? workshop : undefined, now) ?? was?.at);
    const { at, key } = destinationOf(village, apprentice, standing, clock, workshops, { was: was && { at: was.at, key: was.dest }, here, trees, taken });
    state.spots.set(apprentice.id, at);
    const door = apprentice.trained && ownerOf(village, apprentice)?.door;
    next.set(apprentice.id, { apprentice, at, dest: key, color: workshop ? colorOf(workshop) : TRIBELESS, ...(door && { door }) });
  }
  state.walking = advanceWalks(state.walking, next, { x: 0, y: 0 }, rimPoint(village), now, routeOf(village));
}

export function VillageCanvas({ village, plates, lang, roofsOff = false, hour, selected, selectedApprentice, onSelect, onSelectWorkshop, onSelectOutskirts, forgeOpen = false, onSelectForge, focus }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef<Live>({
    village: EMPTY,
    plates: {},
    hasVillage: false,
    lang,
    size: { width: 0, height: 0 },
    camera: undefined,
    fitted: false,
    open: new Map(),
    hover: undefined,
    hoverApprentice: undefined,
    hoverEntrance: false,
    pointer: undefined,
    hovered: undefined,
    selected: undefined,
    selectedApprentice: undefined,
    forgeOpen: false,
    roofsOff: false,
    hour: undefined,
    picks: { people: [], buildings: [], arrows: [], plates: [] },
    frame: 0,
    ambient: undefined,
    eased: undefined,
    walking: { seen: undefined, walks: new Map() },
    spots: new Map(),
    states: new Map(),
    flight: undefined,
    reduced: false,
    shown: undefined,
    tiers: undefined,
    grown: new Map(),
  });
  const bake = useRef<GroundBake>(undefined);
  const clouds = useRef<CloudLayer>(undefined);
  const callbacks = useRef({ onSelect, onSelectWorkshop, onSelectOutskirts, onSelectForge });
  callbacks.current = { onSelect, onSelectWorkshop, onSelectOutskirts, onSelectForge };
  const drag = useRef<{ x: number; y: number; moved: boolean } | undefined>(undefined);
  const request = useRef<() => void>(() => {});
  const entryTip = useRef<HTMLDivElement>(null);
  const [tip, setTip] = useState<{ target: Hovered; x: number; y: number }>();

  // People walk and the camera flies under a still pointer, so a frame can change what it rests on.
  const track = useRef(() => {});
  track.current = () => {
    const state = live.current;
    const at = state.pointer;
    const next = at && hoveredAt(at.x, at.y, state.picks);
    const hover = !at || next?.kind === "apprentice" || next?.kind === "cluster" ? undefined : hovered(at.x, at.y, state.picks.people, state.picks.buildings);
    const hoverApprentice = next?.kind === "apprentice" ? next.id : undefined;
    if (hover !== state.hover || hoverApprentice !== state.hoverApprentice) {
      state.hover = hover;
      state.hoverApprentice = hoverApprentice;
      request.current();
    }
    if (keyOf(next) === keyOf(state.hovered) && next && at) {
      setTip((shown) => (shown && shown.x === at.x && shown.y === at.y ? shown : { target: next, ...at }));
      return;
    }
    state.hovered = next;
    setTip(next && at ? { target: next, ...at } : undefined);
  };

  const islandOf = (village: Village) => islandBounds(islandRadius(village));
  const settle = (camera: Camera) => {
    const state = live.current;
    return clampCamera(camera, islandOf(state.village), state.size);
  };
  const flyTo = (at: Pt, options: { zoom?: number; cover?: Cover } = {}) => {
    const state = live.current;
    if (!state.camera) return;
    const zoom = options.zoom ?? state.camera.zoom;
    const [x, y] = options.cover ? framed(at, zoom, options.cover) : at;
    const to = settle({ x, y, zoom });
    if (state.reduced) {
      state.flight = undefined;
      state.camera = to;
    } else {
      state.flight = startFlight(state.camera, to, Date.now());
    }
    request.current();
  };
  const zoom = useRef({ by: (_factor: number) => {}, fit: () => {} });
  zoom.current = {
    by: (factor) => {
      const state = live.current;
      if (!state.camera) return;
      state.flight = undefined;
      state.camera = settle(zoomAt(state.camera, factor, state.size.width / 2, state.size.height / 2, state.size, minZoom(islandOf(state.village), state.size)));
      request.current();
    },
    fit: () => {
      const state = live.current;
      if (state.size.width === 0) return;
      state.flight = undefined;
      state.camera = settle(fitCamera(islandOf(state.village), state.size));
      request.current();
    },
  };

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const state = live.current;
    bake.current ??= new GroundBake(() => document.createElement("canvas"));
    clouds.current ??= new CloudLayer(() => document.createElement("canvas"));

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
        state.camera = openingCamera(OPENING_AT, islandOf(current), size);
        state.fitted = state.hasVillage;
      }
      const now = Date.now();
      if (state.flight) {
        const { camera: flown, done } = flightAt(state.flight, now);
        state.camera = flown;
        if (done) state.flight = undefined;
      }
      // A resize or a growing island changes what the view may show, so the camera is re-settled every frame.
      state.camera = settle(state.camera);

      const target = islandRadius(current);
      const shown = state.reduced ? target : grownRadius(state.shown?.radius, target, state.shown ? (now - state.shown.at) / 1000 : 0);
      state.shown = { radius: shown, at: now };

      const dt = state.eased === undefined ? 0 : (now - state.eased) / 1000;
      let easing = false;
      const cause = { roofsOff: state.roofsOff, hover: state.hover, selected: state.selected, terminal: state.selectedApprentice };
      for (const w of current.workshops) {
        const target = opensFor(cause, w.project) || (w.inForge && state.forgeOpen && !state.selectedApprentice) ? 1 : 0;
        const next = easeOpen(state.open.get(w.project) ?? 0, target, dt);
        state.open.set(w.project, next);
        if (next !== target) easing = true;
      }
      state.eased = easing ? now : undefined;
      const moving = easing || state.flight !== undefined || shown < target;

      if (state.hasVillage && current.apprentices.some((a) => state.states.get(a.id) !== stateOf(a, current, new Date(now)))) settleApprentices(state, current, now);
      state.grown = levelUps(undefined, [], state.grown, now);
      state.walking = { ...state.walking, walks: state.reduced ? new Map() : pruneWalks(state.walking.walks, now) };
      const owned = [...new Set([state.hoverApprentice, state.selectedApprentice])].filter((id): id is string => id !== undefined);
      const light = skyAt(state.hour ?? hourOf(new Date()));
      const pace = paceOf({
        reduced: state.reduced,
        lit: lanternsLit(light),
        walks: state.walking.walks.size,
        beats: state.grown.size,
        owned: owned.length,
        zoom: state.camera.zoom,
        typing: typing(document.activeElement),
        restless: () => current.apprentices.some((a) => stateOf(a, current, new Date(now)) !== "working" || a.work !== undefined),
      });

      const camera = state.camera;
      state.picks = drawVillage(
        ctx,
        current,
        { open: state.open, hover: state.hover, hoverEntrance: state.hoverEntrance, selected: state.selected, owned, walks: state.walking.walks, spots: state.spots, plates: state.plates, grown: state.grown, now, still: state.reduced },
        {
          size,
          dpr,
          camera,
          light,
          bake: bake.current!,
          clouds: clouds.current!,
          shown,
          insets: insetsFor(size, chromeOver(canvas)),
          cover: coverOf(canvas, stageFlag(canvas, "data-rail")),
          labels: {
            square: t(state.lang, "townSquare"),
            forge: t(state.lang, "forge"),
            market: t(state.lang, "market"),
            outskirts: t(state.lang, "outskirts"),
            subtitle: t(state.lang, "villageSubtitle"),
            agent: { since: (time) => t(state.lang, "agentSince", { time }), waiting: (minutes) => t(state.lang, "agentWaiting", { minutes }) },
            grove: t(state.lang, "grove"),
            quarry: t(state.lang, "quarry"),
            gold: t(state.lang, "gold"),
            lake: t(state.lang, "lake"),
            hunting: t(state.lang, "hunting"),
            road: t(state.lang, "road"),
            tiers: { cabin: t(state.lang, "tierCabin"), house: t(state.lang, "tierHouse"), hall: t(state.lang, "tierHall") },
            counts: `${current.apprentices.length} ${t(state.lang, "apprentices")} · ${current.workshops.length} ${t(state.lang, "workshops")}`,
          },
        },
      );
      track.current();
      const gap = gapOf(pace);
      if (moving || gap === 0) schedule();
      else if (gap !== undefined && state.ambient === undefined) {
        const wait = Math.max(0, gap - (Date.now() - now));
        state.ambient = setTimeout(() => {
          state.ambient = undefined;
          schedule();
        }, wait);
      }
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

    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    state.reduced = motion.matches;
    const onMotion = () => {
      state.reduced = motion.matches;
      if (state.reduced && state.flight && state.camera) {
        state.camera = state.flight.to;
        state.flight = undefined;
      }
      schedule();
    };
    motion.addEventListener("change", onMotion);

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!state.camera) return;
      state.flight = undefined;
      const box = canvas.getBoundingClientRect();
      state.camera = settle(
        zoomAt(state.camera, WHEEL_STEP ** -event.deltaY, event.clientX - box.left, event.clientY - box.top, state.size, minZoom(islandOf(state.village), state.size)),
      );
      schedule();
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });

    // Chrome that slides or resizes changes what the arrows must clear, though nothing on the canvas moved.
    const stage = canvas.closest(".stage");
    const chrome = new MutationObserver(schedule);
    if (stage) chrome.observe(stage, { attributes: true, childList: true });
    stage?.addEventListener("transitionend", schedule);

    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
      if (event.key === "+" || event.key === "=") zoom.current.by(ZOOM_STEP);
      if (event.key === "-" || event.key === "_") zoom.current.by(1 / ZOOM_STEP);
      if (event.key === "0") zoom.current.fit();
    };
    window.addEventListener("keydown", onKey);

    // A lost 2D context clears the canvas; the next frame repaints it from the model.
    canvas.addEventListener("contextrestored", schedule);
    const clock = setInterval(schedule, CLOCK_MS);
    schedule();

    return () => {
      observer.disconnect();
      chrome.disconnect();
      stage?.removeEventListener("transitionend", schedule);
      motion.removeEventListener("change", onMotion);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextrestored", schedule);
      window.removeEventListener("keydown", onKey);
      clearInterval(clock);
      clearTimeout(state.ambient);
      cancelAnimationFrame(state.frame);
      state.frame = 0;
    };
  }, []);

  useEffect(() => {
    const state = live.current;
    state.village = village ?? EMPTY;
    state.hasVillage = village !== undefined;
    if (village) {
      const now = Date.now();
      settleApprentices(state, village, now);
      state.grown = levelUps(state.tiers, village.workshops, state.grown, now);
      state.tiers = tiersOf(village.workshops);
    }
    state.lang = lang;
    state.selected = selected;
    state.selectedApprentice = selectedApprentice;
    state.forgeOpen = forgeOpen;
    state.plates = plates ?? {};
    state.roofsOff = roofsOff;
    state.hour = hour;
    request.current();
  }, [village, plates, lang, selected, selectedApprentice, forgeOpen, roofsOff, hour]);

  // A focus always opens the rail, which is already rendered by now.
  useEffect(() => {
    const state = live.current;
    const canvas = ref.current;
    const spot =
      focus && ("project" in focus ? workshopSpot(state.village, focus.project) : (state.spots.get(focus.id) ?? apprenticeSpots(state.village).get(focus.id)));
    if (!spot || !state.camera || !canvas) return;
    flyTo(iso(spot.x, spot.y), { cover: coverOf(canvas, true) });
  }, [focus]);

  const arrowAt = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - box.left;
    const y = event.clientY - box.top;
    return live.current.picks.arrows.find((a) => Math.hypot(x - a.x, y - a.y) <= ARROW_R);
  };

  const pointer = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top] as const;
  };
  const at = (event: PointerEvent<HTMLCanvasElement>) => pick(...pointer(event), live.current.picks);

  /** The board wins over what lies under it, but not over a plate drawn on top of it. */
  const onEntrance = (event: PointerEvent<HTMLCanvasElement>) => {
    const [x, y] = pointer(event);
    const inside = (b: Box) => x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height;
    const { entrance, plates } = live.current.picks;
    return entrance !== undefined && inside(entrance) && !plates.some(inside);
  };

  const showTip = (event: PointerEvent<HTMLCanvasElement> | undefined) => {
    const el = entryTip.current;
    if (!el) return;
    if (!event) {
      el.classList.remove("on");
      return;
    }
    const state = live.current;
    const counts = `${state.village.apprentices.length} ${t(state.lang, "apprentices")} · ${state.village.workshops.length} ${t(state.lang, "workshops")}`;
    el.replaceChildren(t(state.lang, "entryTip"));
    const small = document.createElement("small");
    const hint = document.createElement("i");
    hint.textContent = t(state.lang, "entryTipSub");
    small.append(counts, document.createElement("br"), hint);
    el.append(small);
    el.classList.add("on");
    const box = event.currentTarget.getBoundingClientRect();
    const x = Math.min(event.clientX - box.left + 16, state.size.width - el.offsetWidth - 8);
    el.style.transform = `translate(${x}px, ${event.clientY - box.top + 18}px)`;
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
      showTip(undefined);
      if (state.camera) {
        state.flight = undefined;
        const panned = panBy(state.camera, event.clientX - press.x, event.clientY - press.y);
        state.camera = settle(panned);
      }
      press.x = event.clientX;
      press.y = event.clientY;
      state.pointer = undefined;
      track.current();
      request.current();
      return;
    }
    const entrance = onEntrance(event);
    const hit = entrance ? undefined : at(event);
    event.currentTarget.style.cursor = entrance || hit || arrowAt(event) ? "pointer" : "grab";
    showTip(entrance ? event : undefined);
    if (entrance !== state.hoverEntrance) {
      state.hoverEntrance = entrance;
      request.current();
    }
    const [x, y] = pointer(event);
    state.pointer = entrance ? undefined : { x, y };
    track.current();
  };

  const onPointerUp = (event: PointerEvent<HTMLCanvasElement>) => {
    const press = drag.current;
    drag.current = undefined;
    if (!press || press.moved) return;
    const state = live.current;
    if (onEntrance(event) && state.camera) {
      showTip(undefined);
      state.hoverEntrance = false;
      const [x, y] = iso(0, 0);
      flyTo([x, y - 10], { zoom: Math.max(0.85, state.camera.zoom) });
      return;
    }
    const arrow = arrowAt(event);
    if (arrow) {
      const spot = state.spots.get(arrow.id);
      if (spot) flyTo(iso(spot.x, spot.y));
      return;
    }
    const hit = at(event);
    if (hit?.kind === "apprentice") {
      callbacks.current.onSelect?.(hit.apprentice);
      return;
    }
    if (hit?.kind === "cluster") {
      flyTo(hit.at, { zoom: Math.max(CLUSTER_ZOOM, state.camera?.zoom ?? 0) });
      return;
    }
    const canvas = event.currentTarget;
    const cover = coverOf(canvas, true);
    if (hit?.kind === "outskirts") {
      callbacks.current.onSelectOutskirts?.();
      flyTo(iso(state.village.outskirts.x, state.village.outskirts.y), { cover });
      return;
    }
    if (hit?.kind === "forge") {
      callbacks.current.onSelectForge?.();
      flyTo(iso(FORGE_BODY.x + FORGE_BODY.w / 2, FORGE_BODY.y + FORGE_BODY.d / 2), { cover });
      return;
    }
    const change = reselect(hit, state.selected) ?? (hit === undefined && state.forgeOpen ? { workshop: undefined } : undefined);
    if (change) {
      callbacks.current.onSelectWorkshop?.(change.workshop, change.via);
      if (change.workshop) {
        const f = footprintOf(change.workshop);
        flyTo(iso(f.x + f.w / 2, f.y + f.d / 2), { cover });
      }
    }
  };

  const onPointerLeave = () => {
    const state = live.current;
    showTip(undefined);
    if (state.hoverEntrance) {
      state.hoverEntrance = false;
      request.current();
    }
    state.pointer = undefined;
    track.current();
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
      <div ref={entryTip} className="entry-tip" role="tooltip" />
      {tip && (() => {
        const shown = tipOf(tip.target, live.current.village, lang, new Date());
        return shown && <HoverTip tip={shown} at={tip} view={live.current.size} />;
      })()}
      <div className="zoom" role="group" aria-label={t(lang, "zoom")}>
        <button title={`${t(lang, "zoomIn")} (+)`} aria-label={t(lang, "zoomIn")} onClick={() => zoom.current.by(ZOOM_STEP)}>
          +
        </button>
        <button title={`${t(lang, "zoomOut")} (−)`} aria-label={t(lang, "zoomOut")} onClick={() => zoom.current.by(1 / ZOOM_STEP)}>
          −
        </button>
        <button title={`${t(lang, "zoomFit")} (0)`} aria-label={t(lang, "zoomFit")} onClick={() => zoom.current.fit()}>
          ⤢
        </button>
      </div>
    </>
  );
}
