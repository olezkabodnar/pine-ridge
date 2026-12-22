import { ARENA_ID, ARENA_NAME } from '../config/arena';
import { TRACKS, type TrackConfig } from '../config/track';
import { pathFor } from '../tracks/paths';

/** Buttons for choosing a map, each with an outline of the track. */
export class TrackPicker {
  readonly element = document.createElement('div');
  private readonly buttons = new Map<string, HTMLButtonElement>();

  constructor(onPick: (id: string) => void) {
    this.element.className = 'tracks';
    this.element.setAttribute('role', 'group');
    this.element.setAttribute('aria-label', 'Map');
    const add = (id: string, theme: string, html: string) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.theme = theme;
      button.innerHTML = html;
      button.addEventListener('click', () => {
        button.blur(); // so Enter starts the race
        onPick(id);
      });
      this.buttons.set(id, button);
      this.element.append(button);
    };
    for (const track of TRACKS) add(track.id, track.theme, `${outline(track)}<b>${track.name}</b><small>${track.tagline}</small>`);
    add(ARENA_ID, 'arena', `${PITCH}<span><b>${ARENA_NAME}</b><small>Two teams, one huge ball</small></span>`);
  }

  select(id: string): void {
    for (const [key, button] of this.buttons) button.setAttribute('aria-pressed', String(key === id));
  }
}

const PITCH = '<svg viewBox="0 0 64 40" aria-hidden="true"><path d="M8 4H56V36H8ZM32 4V36M8 14H2V26H8M56 14H62V26H56"/><circle cx="32" cy="20" r="6"/></svg>';

function outline(track: TrackConfig): string {
  const points = pathFor(track).samples.filter((_, i) => i % 6 === 0).map((s) => [-s.x, -s.z]);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const pad = 26;
  const [x, y] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
  const box = `${x} ${y} ${Math.max(...xs) + pad - x} ${Math.max(...ys) + pad - y}`;
  return `<svg viewBox="${box}" aria-hidden="true"><path d="M${points.map((p) => p.map(Math.round).join(' ')).join('L')}Z"/></svg>`;
}
