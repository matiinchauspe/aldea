import type { Board } from "./board";

/** Tile coordinates on the ground plane; the skin decides how a tile is drawn. */
export interface Plot {
  x: number;
  y: number;
}

export interface Workshop {
  /** Tenaza's project string, the stable identity. `name` is only how it reads. */
  project: string;
  name: string;
  plot: Plot;
}

export interface Apprentice {
  id: string;
  project: string;
  ticket?: string;
  nameplate: string;
  role?: string;
  parentId?: string;
}

export interface Village {
  workshops: Workshop[];
  apprentices: Apprentice[];
}

/** Radius of the first ring, in tiles: clear of the Town Square, which spans about 5. */
const FIRST_RING = 9;
const RING_STEP = 7;
const PLOT_SPACING = 7.5;

/** An unlabelled session reports its git root path; the workshop reads as the folder name. */
export function projectName(project: string): string {
  const parts = project.split("/").filter(Boolean);
  return parts.at(-1) ?? project;
}

export function plotFor(index: number): Plot {
  let ring = 0;
  let before = 0;
  for (;;) {
    const radius = FIRST_RING + ring * RING_STEP;
    const capacity = Math.max(6, Math.floor((2 * Math.PI * radius) / PLOT_SPACING));
    if (index < before + capacity) {
      const angle = ((index - before) / capacity) * 2 * Math.PI - Math.PI / 2 + (ring % 2) * (Math.PI / capacity);
      return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    }
    before += capacity;
    ring += 1;
  }
}

/** Sorted so the same board always yields the same village: a reload keeps every plot where it was. */
export function buildVillage(board: Board): Village {
  const live = board.sessions.filter((session) => session.endedAt === undefined);
  const projects = [...new Set(live.map((session) => session.project))].sort();
  const workshops = projects.map((project, index) => ({
    project,
    name: projectName(project),
    plot: plotFor(index),
  }));
  const apprentices = live.map((session) => {
    const name = projectName(session.project);
    return {
      id: session.id,
      project: session.project,
      ticket: session.ticket,
      nameplate: session.ticket ? `${session.ticket} · ${name}` : name,
      role: session.role,
      parentId: session.parentId,
    };
  });
  apprentices.sort((a, b) => a.id.localeCompare(b.id));
  return { workshops, apprentices };
}
