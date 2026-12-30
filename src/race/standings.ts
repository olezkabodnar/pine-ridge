export interface Entry {
  finish: number | null;
  progress: number;
}

/** Best first: finished cars by time, then the rest by distance driven. */
export function rank<T extends Entry>(entries: T[]): T[] {
  return [...entries].sort((a, b) => {
    if (a.finish !== null && b.finish !== null) return a.finish - b.finish;
    if (a.finish !== null) return -1;
    if (b.finish !== null) return 1;
    return b.progress - a.progress;
  });
}

/** Most drift points first. Those still driving come last. */
export const rankByScore = <T extends { score: number | null }>(entries: readonly T[]): T[] =>
  [...entries].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

export function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th');
  return `${n}${suffix}`;
}
