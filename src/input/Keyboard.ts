import type { Controls } from '../physics/carPhysics';

export type Action = 'start' | 'restart' | 'pause' | 'mute' | 'item1' | 'item2';

const ACTIONS: Record<string, Action> = { Enter: 'start', KeyR: 'restart', Escape: 'pause', KeyP: 'pause', KeyM: 'mute', KeyE: 'item1', KeyQ: 'item2' };
const DRIVING = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyN']);

export class Keyboard {
  private readonly held = new Set<string>();

  constructor(onAction: (action: Action) => void) {
    window.addEventListener('keydown', (e) => {
      // Leave typing and focused buttons alone
      const { target } = e;
      if (target instanceof HTMLInputElement) return;
      if (target instanceof HTMLButtonElement && (e.code === 'Enter' || e.code === 'Space')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (DRIVING.has(e.code)) {
        this.held.add(e.code);
        e.preventDefault();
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
