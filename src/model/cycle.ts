/** A `current` that left the list still has its place in the order. */
export function cycleNext<T>(items: readonly T[], key: (item: T) => string, current?: string): T | undefined {
  const sorted = [...items].sort((a, b) => key(a).localeCompare(key(b)));
  return sorted.find((item) => current === undefined || key(item).localeCompare(current) > 0) ?? sorted[0];
}
