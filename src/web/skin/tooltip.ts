import { t, type Key, type Lang } from "../../i18n";
import type { Activity } from "../../model/activity";
import type { ContextTrack } from "../../model/contextbar";
import type { SessionState } from "../../model/sessionstate";
import { contextBarOf, kilo, stateOf } from "../../model/states";
import { projectName, type Apprentice, type Plot, type Tier, type Village, type Workshop } from "../../model/village";
import { colorOf } from "./buildings";
import type { Box } from "./declutter";
import { inPolygon, iso, type Pt } from "./iso";
import { pick, type BuildingHit, type PersonHit } from "./pick";

export type Hovered =
  | { kind: "apprentice"; id: string }
  | { kind: "workshop"; project: string }
  | { kind: "cluster"; label: string; ids: string[] }
  | { kind: "camp" };

export interface ClusterHit {
  label: string;
  ids: string[];
  box: Box;
}

export interface HoverPicks {
  people: readonly PersonHit[];
  buildings: readonly BuildingHit[];
  clusters: readonly ClusterHit[];
  /** The camp's outline in canvas pixels; empty while it is off screen. */
  camp: readonly Pt[];
}

export interface TipLine {
  text: string;
  /** Drawn as a dot before the text. */
  color?: string;
}

export interface Tip {
  swatch?: string;
  title: string;
  lines: TipLine[];
  bar?: { track: ContextTrack; label: string };
  hint?: string;
}

const CAMP_GREY = "#8a8178";
const SHOWN_MEMBERS = 6;
const TENT_HEIGHT = 48;

const ACTIVITY_KEY: Record<Activity, Key> = { read: "actRead", run: "actRun", web: "actWeb", edit: "actEdit", git: "actGit" };
const STATE_KEY: Record<SessionState, Key> = { working: "stateWorking", waiting: "stateWaiting", stalled: "stateStalled", ended: "stateEnded" };
export const TIER_KEY: Record<Tier, Key> = { cabin: "tierCabin", house: "tierHouse", hall: "tierHall" };

/** The tent's footprint as `campProps` stands it, raised to its ridge so the canvas can hit it. */
export function campOutline(at: Plot): Pt[] {
  const x = at.x - 1.6;
  const y = at.y - 1.2;
  const w = 2.6;
  const d = 1.8;
  return [iso(x, y, TENT_HEIGHT), iso(x + w, y, TENT_HEIGHT), iso(x + w, y), iso(x + w, y + d), iso(x, y + d), iso(x, y + d, TENT_HEIGHT)];
}

/** A cluster badge is drawn over the people it folds, so it answers first. */
export function hoveredAt(x: number, y: number, picks: HoverPicks): Hovered | undefined {
  const cluster = picks.clusters.findLast(({ box }) => x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height);
  if (cluster) return { kind: "cluster", label: cluster.label, ids: cluster.ids };
  const hit = pick(x, y, picks.people, picks.buildings);
  if (hit?.kind === "apprentice") return { kind: "apprentice", id: hit.apprentice.id };
  if (hit?.kind === "workshop") return { kind: "workshop", project: hit.workshop.project };
  return picks.camp.length > 2 && inPolygon(picks.camp, x, y) ? { kind: "camp" } : undefined;
}

const count = (lang: Lang, n: number) => n.toLocaleString(lang === "es" ? "es-AR" : "en-US");

function homeOf(apprentice: Apprentice, village: Village): Workshop | undefined {
  return apprentice.place === "workshop" ? village.workshops.find((w) => w.project === apprentice.project) : undefined;
}

function placeName(apprentice: Apprentice, workshop: Workshop | undefined, lang: Lang): string {
  if (apprentice.place === "square") return t(lang, "townSquare");
  if (apprentice.place === "outskirts") return t(lang, "outskirts");
  return workshop?.name ?? projectName(apprentice.project);
}

function doing(apprentice: Apprentice, village: Village, lang: Lang, now: Date): string {
  const state = stateOf(apprentice, village, now);
  if (state !== "working" || !apprentice.activity) return t(lang, STATE_KEY[state]);
  return t(lang, ACTIVITY_KEY[apprentice.activity]);
}

function apprenticeTip(apprentice: Apprentice, village: Village, lang: Lang, now: Date): Tip {
  const workshop = homeOf(apprentice, village);
  const bar = contextBarOf(apprentice, village);
  return {
    swatch: workshop ? colorOf(workshop) : CAMP_GREY,
    title: apprentice.ticket ?? t(lang, "noLabelYet"),
    lines: [{ text: `${placeName(apprentice, workshop, lang)} · ${doing(apprentice, village, lang, now)}` }],
    bar: bar && {
      track: bar.track,
      label: t(lang, "tipContext", { used: kilo(apprentice.contextTokens!), limit: kilo(village.policy!.contextThresholdTokens) }),
    },
    hint: t(lang, "tipOpenTerminal"),
  };
}

function workshopTip(workshop: Workshop, lang: Lang): Tip {
  const commits = workshop.commits === undefined ? undefined : workshop.commits === 1 ? t(lang, "tipCommit") : t(lang, "tipCommits", { count: count(lang, workshop.commits) });
  const parts = workshop.inForge ? [t(lang, "placeStation"), commits] : [commits, t(lang, TIER_KEY[workshop.tier])];
  return {
    swatch: colorOf(workshop),
    title: t(lang, "tipOpen", { name: workshop.name }),
    lines: [{ text: parts.filter((p) => p !== undefined).join(" · ") }],
  };
}

function clusterTip(label: string, ids: readonly string[], village: Village, lang: Lang): Tip {
  const members = ids.flatMap((id) => village.apprentices.filter((a) => a.id === id));
  const lines: TipLine[] = members.slice(0, SHOWN_MEMBERS).map((a) => {
    const workshop = homeOf(a, village);
    return { text: `${a.ticket ?? t(lang, "noLabelYet")} · ${placeName(a, workshop, lang)}`, color: workshop ? colorOf(workshop) : CAMP_GREY };
  });
  if (members.length > SHOWN_MEMBERS) lines.push({ text: t(lang, "tipMore", { count: members.length - SHOWN_MEMBERS }) });
  return { title: label, lines };
}

/** Undefined when what was hovered has gone from the village since. */
export function tipOf(hovered: Hovered, village: Village, lang: Lang, now: Date): Tip | undefined {
  switch (hovered.kind) {
    case "apprentice": {
      const apprentice = village.apprentices.find((a) => a.id === hovered.id);
      return apprentice && apprenticeTip(apprentice, village, lang, now);
    }
    case "workshop": {
      const workshop = village.workshops.find((w) => w.project === hovered.project);
      return workshop && workshopTip(workshop, lang);
    }
    case "cluster":
      return clusterTip(hovered.label, hovered.ids, village, lang);
    case "camp":
      return { swatch: CAMP_GREY, title: t(lang, "outskirts"), lines: [{ text: t(lang, "placeCamp") }] };
  }
}

const OFFSET_X = 16;
const OFFSET_Y = 18;
const MARGIN = 8;

/** Below and right of the pointer as the prototype puts it; flipped above when it would run off the bottom. */
export function placeTip(at: { x: number; y: number }, tip: { width: number; height: number }, view: { width: number; height: number }): { x: number; y: number } {
  const x = Math.max(MARGIN, Math.min(at.x + OFFSET_X, view.width - tip.width - MARGIN));
  const below = at.y + OFFSET_Y;
  const y = below + tip.height <= view.height - MARGIN ? below : at.y - OFFSET_Y / 2 - tip.height;
  return { x, y: Math.max(MARGIN, y) };
}
