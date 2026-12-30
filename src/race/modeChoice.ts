import { ARENA_ID } from '../config/arena';
import { loadTrackChoice } from './trackChoice';

export type Mode = 'free' | 'trial' | 'drift' | 'race' | 'soccer';
export const MODES: readonly { id: Mode; name: string }[] = [
  { id: 'free', name: 'Free ride' },
  { id: 'trial', name: 'Time trial' },
  { id: 'drift', name: 'Drift' },
  { id: 'race', name: 'Race' },
  { id: 'soccer', name: 'Car Soccer' },
];

/** These are played alone, so a room cannot be set to them. */
export const isSoloMode = (mode: Mode): boolean => mode === 'free' || mode === 'trial';

/** What a room is set to. */
export const modeOf = (room: { trackId: string; drift: boolean }): Mode => (room.trackId === ARENA_ID ? 'soccer' : room.drift ? 'drift' : 'race');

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
