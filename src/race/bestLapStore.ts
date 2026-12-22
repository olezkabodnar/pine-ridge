import type { LapRecord } from './TimeTrial';

const key = (trackId: string) => `best-lap:${trackId}`;

export function loadBestLap(trackId: string, sectors: number): LapRecord | null {
  try {
    const data = JSON.parse(localStorage.getItem(key(trackId)) ?? 'null');
    return typeof data?.time === 'number' && data.splits?.length === sectors ? data : null;
  } catch {
    return null;
  }
}

export function saveBestLap(trackId: string, record: LapRecord): void {
  try {
    localStorage.setItem(key(trackId), JSON.stringify(record));
  } catch {
    // Storage can be blocked or full. The best lap then lasts until the page closes.
  }
}
