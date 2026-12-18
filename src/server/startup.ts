export function startupNotes(env: Record<string, string | undefined>): string[] {
  if (env.ALDEA_WORKSPACE) return [];
  return ["ALDEA_WORKSPACE is not set: workshop tickets and batons, Delegate, Train and the Shell are disabled."];
}
