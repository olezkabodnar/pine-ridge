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
    for (const track of TRACKS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.theme = track.theme;
      button.innerHTML = `${outline(track)}<span><b>${track.name}</b><small>${track.tagline}</small></span>`;
      button.addEventListener('click', () => {
        button.blur(); // so Enter starts the race
        onPick(track.id);
      });
      this.buttons.set(track.id, button);
      this.element.append(button);
    }
  }

  /** Guests can see the choice of the host, but not change it. */
  select(id: string, enabled: boolean): void {
    for (const [key, button] of this.buttons) {
      button.setAttribute('aria-pressed', String(key === id));
      button.disabled = !enabled;
    }
  }
}

function outline(track: TrackConfig): string {
  const points = pathFor(track).samples.filter((_, i) => i % 6 === 0).map((s) => [-s.x, -s.z]);
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const pad = 26;
  const [x, y] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
  const box = `${x} ${y} ${Math.max(...xs) + pad - x} ${Math.max(...ys) + pad - y}`;
  return `<svg viewBox="${box}" aria-hidden="true"><path d="M${points.map((p) => p.map(Math.round).join(' ')).join('L')}Z"/></svg>`;
}
