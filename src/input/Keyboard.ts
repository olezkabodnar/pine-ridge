import type { ArenaControls } from '../arena/ArenaCar';
import type { Controls } from '../physics/carPhysics';

export type Action = 'start' | 'restart' | 'pause' | 'mute' | 'item1' | 'item2' | 'camera';

const ACTIONS: Record<string, Action> = { Enter: 'start', KeyR: 'restart', Escape: 'pause', KeyP: 'pause', KeyM: 'mute', KeyE: 'item1', KeyQ: 'item2', KeyC: 'camera' };
const DRIVING = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyN']);

export class Keyboard {
  private readonly held = new Set<string>();

  constructor(onAction: (action: Action) => void, onDrive: () => void = () => {}) {
    window.addEventListener('keydown', (e) => {
      // Leave typing and focused buttons alone
      const { target } = e;
      if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement) return;
      if (target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      this.held.add(e.code);
      if (DRIVING.has(e.code)) {
        e.preventDefault();
        onDrive();
      }
      const action = ACTIONS[e.code];
      if (action && !e.repeat) {
        e.preventDefault();
        onAction(action);
      }
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
  }

  /** In the arena, Space jumps and E or Q is the handbrake. */
  readArena(): ArenaControls {
    return { ...this.read(), jump: this.held.has('Space'), handbrake: this.held.has('KeyE') || this.held.has('KeyQ') };
  }

  read(): Controls {
    const on = (...codes: string[]) => (codes.some((c) => this.held.has(c)) ? 1 : 0);
    return {
      throttle: on('ArrowUp', 'KeyW'),
      brake: on('ArrowDown', 'KeyS'),
      steer: on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA'),
      handbrake: on('Space') === 1,
      nitro: on('ShiftLeft', 'ShiftRight', 'KeyN') === 1,
    };
  }
}
