const key = (trackId: string) => `best-drift:${trackId}`;

/** Highest drift score of one lap on this map. */
export function loadBestDrift(trackId: string): number | null {
  try {
    const score = Number(localStorage.getItem(key(trackId)));
    return Number.isFinite(score) && score > 0 ? score : null;
  } catch {
    return null;
  }
}

export function saveBestDrift(trackId: string, score: number): void {
  try {
    localStorage.setItem(key(trackId), String(score));
  } catch {
    // Storage can be blocked or full. The best score then lasts until the race is restarted.
  }
}
