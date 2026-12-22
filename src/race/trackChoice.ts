import { TRACKS } from '../config/track';

const KEY = 'track';

/** The map chosen last time. It may no longer exist. */
export function loadTrackChoice(): string {
  try {
    return localStorage.getItem(KEY) ?? TRACKS[0].id;
  } catch {
    return TRACKS[0].id;
  }
}

export function saveTrackChoice(id: string): void {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // Not remembered; harmless
  }
}
