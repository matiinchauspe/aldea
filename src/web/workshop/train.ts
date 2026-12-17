import type { Selection } from "./useWorkshop";

export const TRAIN_KEY = "a";

export function trainTarget(input: {
  key: string;
  repeat?: boolean;
  typing: boolean;
  selection: Selection | undefined;
  workshops: readonly { project: string }[];
}): string | undefined {
  const { key, repeat, typing, selection, workshops } = input;
  if (repeat || typing || key.toLowerCase() !== TRAIN_KEY) return undefined;
  const project = selection?.project;
  return workshops.some((w) => w.project === project) ? project : undefined;
}
