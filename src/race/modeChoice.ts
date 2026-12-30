import { ARENA_ID } from '../config/arena';
import { loadTrackChoice } from './trackChoice';

export type Mode = 'trial' | 'drift' | 'race' | 'soccer';
export const MODES: readonly { id: Mode; name: string }[] = [
  { id: 'trial', name: 'Time trial' },
  { id: 'drift', name: 'Drift' },
  { id: 'race', name: 'Race' },
  { id: 'soccer', name: 'Car Soccer' },
];

/** These have no online version. */
export const isSoloMode = (mode: Mode) => mode === 'trial' || mode === 'drift';

const KEY = 'mode';

/** The mode chosen last time. */
export function loadMode(): Mode {
  try {
    const saved = MODES.find((m) => m.id === localStorage.getItem(KEY));
    if (saved) return saved.id;
  } catch {
    // Use the first one
  }
  // Car Soccer used to be saved as a map
  return loadTrackChoice() === ARENA_ID ? 'soccer' : 'trial';
}

export function saveMode(mode: Mode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    // Not remembered; harmless
  }
}
