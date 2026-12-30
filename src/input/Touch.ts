import type { ArenaControls } from '../arena/ArenaCar';
import { clamp } from '../core/math';
import type { Controls } from '../physics/carPhysics';
import { isTouchDevice } from './device';
import type { Action } from './Keyboard';

type Hold = 'steer' | 'gas' | 'brake' | 'drift' | 'nitro' | 'jump';

/** Share of half the pad where the wheels stay straight, and where they are turned all the way. */
const DEAD = 0.08;
const FULL = 0.72;

/** -1 to 1 from where a thumb is on the steering pad. Gentle near the middle. */
export function steerFrom(x: number, left: number, width: number): number {
  const off = (x - left - width / 2) / (width / 2);
  const share = clamp((Math.abs(off) - DEAD) / (FULL - DEAD), 0, 1);
  return share === 0 ? 0 : Math.sign(off) * share ** 1.3;
}

/** One thumb cannot hold two buttons, so nitro and drift keep the gas down as well. */
export function controlsFrom(held: ReadonlySet<string>, steer: number): Controls {
  const brake = held.has('brake');
  return {
    throttle: !brake && (held.has('gas') || held.has('nitro') || held.has('drift')) ? 1 : 0,
    brake: brake ? 1 : 0,
    steer,
    handbrake: held.has('drift'),
    nitro: held.has('nitro'),
  };
}

const icon = (path: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;

const template = `
  <div class="steer" data-hold="steer" role="group" aria-label="Steer">${icon('M15 5 8 12l7 7')}<i></i>${icon('m9 5 7 7-7 7')}</div>
  <div class="pedals">
    <button type="button" data-hold="nitro">Nitro</button>
    <button type="button" data-hold="drift">Drift</button>
    <button type="button" data-hold="jump">Jump</button>
    <button type="button" data-hold="brake">Brake</button>
    <button type="button" data-hold="gas">Gas</button>
  </div>
  <div class="tools">
    <button type="button" data-tap="pause" aria-label="Pause">${icon('M8 5v14M16 5v14')}</button>
    <button type="button" data-tap="restart" class="to-road" aria-label="Back to the road">${icon('M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3')}</button>
    <button type="button" data-tap="camera" class="ball-cam" aria-label="Camera on the ball or the car">${icon('M3 7h12v10H3zM15 11l6-4v10l-6-4')}</button>
    <button type="button" data-id="fullscreen" aria-label="Full screen">${icon('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')}</button>
  </div>`;

/** Buttons on the screen for phones and tablets. They show up with the first touch and go away with the first driving key. */
export class Touch {
  /** What each finger is on. It may slide from one button to the next. */
  private readonly fingers = new Map<number, { hold: Hold | null; steer: number }>();
  private readonly pad: HTMLElement;
  private readonly knob: HTMLElement;
  private readonly buttons: HTMLElement[];

  constructor(private readonly root: HTMLElement, onAction: (action: Action) => void, onFirstTouch: () => void) {
    const element = document.createElement('div');
    element.className = 'touch';
    element.innerHTML = template;
    root.append(element);
    this.pad = element.querySelector('.steer')!;
    this.knob = this.pad.querySelector('i')!;
    this.buttons = [...element.querySelectorAll<HTMLElement>('button[data-hold]')];
    this.show(isTouchDevice());

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch') return;
      this.show(true);
      const target = e.target instanceof Element ? e.target : null;
      const tap = target?.closest<HTMLElement>('[data-tap]')?.dataset.tap as Action | undefined;
      if (tap && this.root.dataset.screen === 'racing') return onAction(tap);
      const hold = this.holdAt(target);
      if (!hold) return;
      e.preventDefault();
      // Otherwise the browser keeps sending events to the first button only
      if (target!.hasPointerCapture(e.pointerId)) target!.releasePointerCapture(e.pointerId);
      this.fingers.set(e.pointerId, { hold, steer: hold === 'steer' ? this.steerAt(e.clientX) : 0 });
      this.draw();
    });
    window.addEventListener('pointermove', (e) => {
      const finger = this.fingers.get(e.pointerId);
      if (!finger) return;
      // The steering thumb may leave the pad and still steer
      if (finger.hold === 'steer') finger.steer = this.steerAt(e.clientX);
      else {
        const next = this.holdAt(document.elementFromPoint(e.clientX, e.clientY));
        finger.hold = next === 'steer' ? null : next;
      }
      this.draw();
    });
    // Sound and full screen are only allowed once a finger is lifted
    window.addEventListener('pointerup', (e) => e.pointerType === 'touch' && onFirstTouch());
    for (const name of ['pointerup', 'pointercancel'] as const) {
      window.addEventListener(name, (e) => {
        if (this.fingers.delete(e.pointerId)) this.draw();
      });
    }
    window.addEventListener('blur', () => this.release());
    document.addEventListener('visibilitychange', () => this.release());
    // A long press must not open a menu over the game
    window.addEventListener('contextmenu', (e) => this.active && !(e.target instanceof HTMLInputElement) && e.preventDefault());

    const full = element.querySelector<HTMLElement>('[data-id="fullscreen"]')!;
    full.hidden = !document.fullscreenEnabled;
    full.addEventListener('click', () => (document.fullscreenElement ? void document.exitFullscreen() : this.goFullscreen()));
  }

  get active(): boolean {
    return 'touch' in this.root.dataset;
  }

  show(on: boolean): void {
    if (on === this.active) return;
    this.root.toggleAttribute('data-touch', on);
    this.release();
  }

  /** Fills a phone's screen and turns the picture sideways, where the browser can. Only works from a tap. */
  goFullscreen(): void {
    if (!document.fullscreenEnabled || document.fullscreenElement) return;
    document.documentElement
      .requestFullscreen({ navigationUI: 'hide' })
      .then(() => (screen.orientation as ScreenOrientation & { lock?(to: string): Promise<void> }).lock?.('landscape'))
      // Not allowed here: the game works without it
      .catch(() => {});
  }

  read(): Controls {
    return controlsFrom(this.held(), this.steer);
  }

  /** In the arena each button does one thing only, because the gas also tips the car in the air. */
  readArena(): ArenaControls {
    const held = this.held();
    return {
      throttle: held.has('gas') ? 1 : 0, brake: held.has('brake') ? 1 : 0, steer: this.steer,
      handbrake: held.has('drift'), nitro: held.has('nitro'), jump: held.has('jump'),
    };
  }

  private get steer(): number {
    let steer = 0;
    for (const f of this.fingers.values()) if (f.hold === 'steer') steer = f.steer;
    return steer;
  }

  private held(): Set<string> {
    return new Set([...this.fingers.values()].flatMap((f) => (f.hold ? [f.hold] : [])));
  }

  private holdAt(target: Element | null): Hold | null {
    if (this.root.dataset.screen !== 'racing') return null;
    return (target?.closest<HTMLElement>('[data-hold]')?.dataset.hold as Hold | undefined) ?? null;
  }

  private steerAt(x: number): number {
    const { left, width } = this.pad.getBoundingClientRect();
    return steerFrom(x, left, width);
  }

  private release(): void {
    this.fingers.clear();
    this.draw();
  }

  private draw(): void {
    const held = this.held();
    for (const button of this.buttons) button.classList.toggle('held', held.has(button.dataset.hold!));
    this.pad.classList.toggle('held', held.has('steer'));
    this.knob.style.transform = `translateX(${this.steer * 100}%)`;
  }
}
