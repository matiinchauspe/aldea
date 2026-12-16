import type { Selection } from "./useWorkshop";

export const TRAIN_KEY = "a";

export function trainTarget(input: {
  key: string;
  typing: boolean;
  selection: Selection | undefined;
  workshops: readonly { project: string }[];
}): string | undefined {
  const { key, typing, selection, workshops } = input;
  if (typing || key.toLowerCase() !== TRAIN_KEY) return undefined;
  const project = selection?.project;
  return workshops.some((w) => w.project === project) ? project : undefined;
}
