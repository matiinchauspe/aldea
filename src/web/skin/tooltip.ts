import { t, type Key, type Lang } from "../../i18n";
import type { Activity } from "../../model/activity";
import type { ContextTrack } from "../../model/contextbar";
import { datumOf, nameOf, tribesOf, type AgentWords } from "../../model/plates";
import type { SessionState } from "../../model/sessionstate";
import { contextBarOf, kilo, stateOf } from "../../model/states";
import { projectName, type Apprentice, type Tier, type Village, type Workshop } from "../../model/village";
import { colorOf } from "./buildings";
import { pick, type Hits } from "./pick";

export type Hovered =
  | { kind: "apprentice"; id: string }
  | { kind: "workshop"; project: string }
  | { kind: "forge" }
  | { kind: "cluster"; label: string; ids: readonly string[] }
  | { kind: "camp" };

export interface TipLine {
  text: string;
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

const wordsOf = (lang: Lang): AgentWords => ({
  since: (time) => t(lang, "agentSince", { time }),
  waiting: (minutes) => t(lang, "agentWaiting", { minutes }),
});
const SHOWN_MEMBERS = 6;

const ACTIVITY_KEY: Record<Activity, Key> = { read: "actRead", run: "actRun", web: "actWeb", edit: "actEdit", git: "actGit", hunt: "actHunt" };
const STATE_KEY: Record<SessionState, Key> = { working: "stateWorking", waiting: "stateWaiting", stalled: "stateStalled", ended: "stateEnded" };
export const TIER_KEY: Record<Tier, Key> = { cabin: "tierCabin", house: "tierHouse", hall: "tierHall" };

/** The canvas's own pick, so what a tooltip names is what a click there opens. */
export function hoveredAt(x: number, y: number, hits: Hits): Hovered | undefined {
  const hit = pick(x, y, hits);
  switch (hit?.kind) {
    case "apprentice":
      return { kind: "apprentice", id: hit.apprentice.id };
    case "workshop":
      return { kind: "workshop", project: hit.workshop.project };
    case "forge":
      return { kind: "forge" };
    case "cluster":
      return { kind: "cluster", label: hit.label, ids: hit.ids };
    case "outskirts":
      return { kind: "camp" };
  }
  return undefined;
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
  const datum = datumOf(apprentice, stateOf(apprentice, village, now), wordsOf(lang), now);
  return {
    swatch: workshop ? colorOf(workshop) : CAMP_GREY,
    title: nameOf(apprentice, wordsOf(lang), village.apprentices),
    lines: [
      { text: `${placeName(apprentice, workshop, lang)} · ${doing(apprentice, village, lang, now)}` },
      ...(datum === undefined ? [] : [{ text: datum }]),
    ],
    bar: bar && {
      track: bar.track,
      label: t(lang, "tipContext", { used: kilo(apprentice.contextTokens!), limit: kilo(village.policy!.contextThresholdTokens) }),
    },
    hint: t(lang, "tipOpenTerminal"),
  };
}

function workshopTip(workshop: Workshop, village: Village, lang: Lang): Tip {
  const commits = workshop.commits === undefined ? undefined : workshop.commits === 1 ? t(lang, "tipCommit") : t(lang, "tipCommits", { count: count(lang, workshop.commits) });
  const size = tribesOf(village).get(workshop.project);
  const tribe = size === undefined ? undefined : t(lang, "tribeOf", { count: count(lang, size) });
  const parts = workshop.inForge ? [tribe, t(lang, "placeStation"), commits] : [tribe, commits, t(lang, TIER_KEY[workshop.tier])];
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
    return { text: `${nameOf(a, wordsOf(lang), village.apprentices)} · ${placeName(a, workshop, lang)}`, color: workshop ? colorOf(workshop) : CAMP_GREY };
  });
  if (members.length > SHOWN_MEMBERS) lines.push({ text: t(lang, "tipMore", { count: members.length - SHOWN_MEMBERS }) });
  return { title: label, lines, hint: t(lang, "tipZoomIn") };
}

export function tipOf(hovered: Hovered, village: Village, lang: Lang, now: Date): Tip | undefined {
  switch (hovered.kind) {
    case "apprentice": {
      const apprentice = village.apprentices.find((a) => a.id === hovered.id);
      return apprentice && apprenticeTip(apprentice, village, lang, now);
    }
    case "workshop": {
      const workshop = village.workshops.find((w) => w.project === hovered.project);
      return workshop && workshopTip(workshop, village, lang);
    }
    case "forge": {
      const stations = village.workshops.filter((w) => w.inForge).length;
      const text = stations === 1 ? t(lang, "forgeStation") : t(lang, "forgeStations", { count: count(lang, stations) });
      return { title: t(lang, "tipOpen", { name: t(lang, "forge") }), lines: [{ text }] };
    }
    case "cluster":
      return clusterTip(hovered.label, hovered.ids, village, lang);
    case "camp":
      return { swatch: CAMP_GREY, title: t(lang, "tipOpen", { name: t(lang, "outskirts") }), lines: [{ text: t(lang, "placeCamp") }] };
  }
}

const OFFSET_X = 16;
const OFFSET_Y = 18;
const MARGIN = 8;

export function placeTip(at: { x: number; y: number }, tip: { width: number; height: number }, view: { width: number; height: number }): { x: number; y: number } {
  const x = Math.max(MARGIN, Math.min(at.x + OFFSET_X, view.width - tip.width - MARGIN));
  const below = at.y + OFFSET_Y;
  const y = below + tip.height <= view.height - MARGIN ? below : at.y - OFFSET_Y / 2 - tip.height;
  return { x, y: Math.max(MARGIN, y) };
}
