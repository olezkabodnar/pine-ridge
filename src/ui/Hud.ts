import type { CarState } from '../physics/carPhysics';
import { ZONES, type Damage } from '../physics/damage';
import type { RaceEvent, TimeTrial } from '../race/TimeTrial';
import type { PitStatus } from '../race/Simulation';
import type { MatchInfo } from '../arena/Match';
import { ARENA_ID, ARENA_NAME } from '../config/arena';
import type { TrackPath } from '../tracks/TrackPath';
import { carConfig } from '../config/car';
import type { GraphicsPreset } from '../config/graphics';
import type { HeldItem } from '../config/items';
import { escapeHtml, formatDelta, formatTime } from './format';
import { GraphicsPicker } from './GraphicsPicker';
import { TrackPicker } from './TrackPicker';
import { ITEM_ICONS, ITEM_NAMES } from './itemIcons';

export type Screen = 'title' | 'garage' | 'online' | 'lobby' | 'racing' | 'paused';

export interface StandingRow {
  name: string;
  color: string;
  me: boolean;
}

const RPM_LIGHTS = 14;
/** Keys for the item slots, in slot order. */
const ITEM_KEYS = ['E', 'Q'];

const template = `
  <section class="panel times" aria-label="Lap times">
    <div class="lap">Lap <b data-id="lap">1</b></div>
    <div class="current" data-id="current"></div>
    <dl>
      <dt>Last</dt><dd data-id="last"></dd>
      <dt>Best</dt><dd data-id="best"></dd>
    </dl>
  </section>
  <ol class="panel standings" data-id="standings" aria-label="Positions"></ol>
  <div class="mirror" data-id="mirror" aria-hidden="true"></div>
  <svg class="map" data-id="map" aria-hidden="true"></svg>
  <section class="panel damage" aria-label="Car damage">
    <svg viewBox="0 0 150 164" aria-hidden="true">
      <g class="wheels"><rect x="42" y="36" width="9" height="25" rx="2"/><rect x="99" y="36" width="9" height="25" rx="2"/><rect x="42" y="103" width="9" height="25" rx="2"/><rect x="99" y="103" width="9" height="25" rx="2"/></g>
      <path data-id="front" d="M56 24Q75 16 94 24L102 32V54L93 60H57L48 54V32Z"/>
      <path data-id="left" d="M48 57L57 63V103L48 109Z"/>
      <path data-id="right" d="M102 57L93 63V103L102 109Z"/>
      <path data-id="rear" d="M57 106H93L102 112V135L96 142H54L48 135V112Z"/>
      <path class="cabin" d="M60 63H90V103H60Z"/>
      <text data-id="frontText" x="75" y="12"/>
      <text data-id="leftText" x="20" y="88"/>
      <text data-id="rightText" x="130" y="88"/>
      <text data-id="rearText" x="75" y="160"/>
    </svg>
  </section>
  <section class="items" data-id="items" aria-label="Items">${ITEM_KEYS.map(() => '<div class="panel item"></div>').join('')}</section>
  <section class="panel dash" aria-label="Speed">
    <div class="rpm" data-id="rpm">${'<i></i>'.repeat(RPM_LIGHTS)}</div>
    <div class="speed"><span data-id="speed">0</span><small>km/h</small><b data-id="gear">1</b></div>
    <div class="nitro">Nitro <div><i data-id="nitro"></i></div></div>
  </section>
  <section class="score" aria-label="Score"><b class="blue" data-id="scoreBlue">0</b><span data-id="clock">3:00</span><b class="orange" data-id="scoreOrange">0</b></section>
  <section class="replay" data-id="replay" hidden><b>Replay</b><span data-id="replayText"></span><span data-id="replaySkip"><kbd>Space</kbd> skip</span></section>
  <div class="message" data-id="message" role="status"></div>
  <div class="warning" data-id="warning" role="alert"></div>
  <div class="pit" data-id="pit" role="status"></div>
  <div class="count" data-id="count"></div>
  <section class="menu title-menu">
    <div class="heading"><h1 data-id="trackName"></h1><button data-id="garage" class="quiet">Garage</button></div>
    <p class="race-only">Time trial. <span data-id="titleBest"></span></p>
    <p class="arena-only">Drive the ball into the orange goal. Speed up to drive on the walls. Alone, you play one bot.</p>
    <div data-id="tracks"></div>
    <button data-id="start">Start driving <kbd>Enter</kbd></button>
    <div class="pair">
      <button data-id="bots" class="quiet">Play with bots</button>
      <button data-id="online" class="quiet">Play with friends</button>
    </div>
    <div data-id="titleGraphics"></div>
    <p class="hint race-only">Crashes damage the car. To repair it, slow down in the blue pit box on the right, just after the start line.</p>
    <p class="hint arena-only">Press <kbd>Space</kbd> again in the air to jump higher, or hold a direction to flip. Use nitro in the air to fly. Drive over the yellow pads for more nitro.</p>
    <ul class="keys arena-only">
      <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows to drive</li>
      <li><kbd>Space</kbd> jump</li>
      <li><kbd>Shift</kbd> nitro</li>
      <li><kbd>E</kbd> handbrake</li>
      <li><kbd>C</kbd> camera</li>
      <li><kbd>R</kbd> restart</li>
      <li><kbd>Esc</kbd> pause</li>
    </ul>
    <ul class="keys race-only">
      <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows to drive</li>
      <li><kbd>Space</kbd> handbrake</li>
      <li><kbd>Shift</kbd> nitro (drift to refill)</li>
      <li><kbd>R</kbd> restart</li>
      <li><kbd>Esc</kbd> pause</li>
      <li><kbd>M</kbd> sound</li>
    </ul>
  </section>
  <section class="menu pause-menu">
    <h2 data-id="pauseTitle">Paused</h2>
    <button data-id="resume">Resume <kbd>Esc</kbd></button>
    <button data-id="restart" class="quiet">Restart <kbd>R</kbd></button>
    <button data-id="endRace" class="quiet">End race for everyone</button>
    <button data-id="leave" class="quiet">Leave room</button>
    <div data-id="pauseGraphics"></div>
  </section>`;

export class Hud {
  private readonly el: Record<string, HTMLElement> = {};
  private readonly lights: HTMLElement[];
  private readonly picker: TrackPicker;
  private readonly graphics: GraphicsPicker[];
  private marker!: SVGCircleElement;
  private pitLimit = 0;
  private laps: number | null = null;
  private standingsKey = '';
  private readonly timers: Record<string, number> = {};

  constructor(
    private readonly root: HTMLElement,
    actions: { pickTrack(id: string): void; pickGraphics(preset: GraphicsPreset): void; start(): void; online(): void; bots(): void; garage(): void; resume(): void; restart(): void; endRace(): void; leave(): void },
  ) {
    root.innerHTML = template;
    root.querySelectorAll<HTMLElement>('[data-id]').forEach((e) => (this.el[e.dataset.id!] = e));
    this.lights = [...this.el.rpm.children] as HTMLElement[];
    this.picker = new TrackPicker(actions.pickTrack);
    this.el.tracks.replaceWith(this.picker.element);
    this.graphics = [this.el.titleGraphics, this.el.pauseGraphics].map((place) => {
      const picker = new GraphicsPicker(actions.pickGraphics);
      place.replaceWith(picker.element);
      return picker;
    });
    // Blur after a click, so Space and Enter do not press the button again while driving.
    for (const name of ['start', 'online', 'bots', 'garage', 'resume', 'restart', 'endRace', 'leave'] as const) {
      this.el[name].addEventListener('click', () => {
        this.el[name].blur();
        actions[name]();
      });
    }
  }

  /** Empty frame that the rear-view mirror is drawn under. */
  get mirror(): HTMLElement {
    return this.el.mirror;
  }

  setGraphics(preset: GraphicsPreset): void {
    for (const picker of this.graphics) picker.show(preset);
  }

  /** Switches to the ball game's display. */
  setArena(): void {
    this.root.dataset.game = 'arena';
    this.el.trackName.textContent = ARENA_NAME;
    this.picker.select(ARENA_ID);
  }

  /** Shows that a replay is on. Null hides it. */
  setReplay(text: string | null, canSkip = false): void {
    this.el.replay.hidden = text === null;
    this.el.replayText.textContent = text ?? '';
    this.el.replaySkip.hidden = !canSkip;
  }

  setScore({ score, timeLeft, overtime }: MatchInfo): void {
    this.el.scoreBlue.textContent = String(score[0]);
    this.el.scoreOrange.textContent = String(score[1]);
    const seconds = Math.ceil(timeLeft);
    this.el.clock.textContent = overtime ? 'Overtime' : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  }

  setTrack(path: TrackPath): void {
    this.root.dataset.game = 'race';
    const { id, name, pit } = path.config;
    this.el.trackName.textContent = name;
    this.pitLimit = Math.round(pit.speedLimit * 3.6);
    this.marker = this.drawMap(path);
    this.picker.select(id);
  }

  show(screen: Screen, online: boolean): void {
    this.root.dataset.screen = screen;
    this.root.dataset.mode = online ? 'online' : 'solo';
    // An online race cannot be stopped, so do not claim it is.
    this.el.pauseTitle.textContent = online ? 'Menu' : 'Paused';
  }

  setHost(isHost: boolean): void {
    this.root.dataset.host = String(isHost);
  }

  /** Number of laps in the race, or null for unlimited. */
  setLaps(laps: number | null): void {
    this.laps = laps;
  }

  /** Other cars on the map. */
  setRivals(cars: { x: number; z: number; color: string }[]): void {
    const layer = this.el.rivals;
    while (layer.childElementCount > cars.length) layer.lastElementChild!.remove();
    cars.forEach((car, i) => {
      const dot = layer.children[i] ?? layer.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'circle'));
      dot.setAttribute('r', '9');
      dot.setAttribute('cx', String(-car.x));
      dot.setAttribute('cy', String(-car.z));
      (dot as SVGElement).style.fill = car.color;
    });
  }

  setStandings(rows: StandingRow[]): void {
    const key = JSON.stringify(rows);
    if (key === this.standingsKey) return;
    this.standingsKey = key;
    this.el.standings.replaceChildren(
      ...rows.map((row, i) => {
        const item = document.createElement('li');
        const swatch = document.createElement('i');
        swatch.style.background = row.color;
        // Names come from other players, so they are only ever set as text.
        const name = document.createElement('span');
        name.textContent = row.name;
        item.append(`${i + 1}`, swatch, name);
        item.classList.toggle('me', row.me);
        return item;
      }),
    );
  }

  setBest(best: number | undefined): void {
    this.el.best.textContent = formatTime(best);
    this.el.titleBest.textContent = best === undefined ? 'No lap time set yet.' : `Best lap ${formatTime(best)}.`;
  }

  update(race: TimeTrial, car: CarState, speed: number, gear: number, rpm: number, position: { x: number; z: number }): void {
    this.el.lap.textContent = this.laps ? `${Math.min(race.lap, this.laps)} / ${this.laps}` : String(race.lap);
    this.el.current.textContent = formatTime(race.lapTime);
    this.el.last.textContent = formatTime(race.lastLap);
    this.updateDash(speed, gear, rpm, car);
    this.marker.setAttribute('cx', String(-position.x));
    this.marker.setAttribute('cy', String(-position.z));
  }

  updateDash(speed: number, gear: number, rpm: number, car: CarState): void {
    this.el.speed.textContent = String(Math.round(Math.abs(speed) * 3.6));
    this.el.gear.textContent = gear < 0 ? 'R' : String(gear);
    const lit = Math.round(rpm * RPM_LIGHTS);
    this.lights.forEach((light, i) => light.classList.toggle('on', i < lit));
    this.el.nitro.style.transform = `scaleX(${car.nitro})`;
    this.el.nitro.classList.toggle('active', car.nitroActive);
    this.el.nitro.classList.toggle('low', !car.nitroActive && car.nitro < carConfig.nitro.minToStart);
  }

  setDamage(damage: Damage): void {
    for (const zone of ZONES) {
      const value = damage[zone];
      this.el[zone].dataset.level = value === 0 ? 'none' : value < 0.3 ? 'light' : value < 0.65 ? 'medium' : 'heavy';
      this.el[`${zone}Text`].textContent = `${Math.round(value * 100)}%`;
    }
  }

  setPit(status: PitStatus): void {
    const text = { none: '', tooFast: `Slow to ${this.pitLimit} km/h for repairs`, repairing: 'Repairing' };
    this.el.pit.textContent = text[status];
    this.el.pit.dataset.status = status;
  }

  event(e: RaceEvent): void {
    if (e.type === 'count') this.flash('count', String(e.value), '', 950);
    else if (e.type === 'go') this.flash('count', 'Go', 'go', 800);
    else {
      const tone = e.delta === null ? '' : e.delta < 0 ? 'faster' : 'slower';
      const delta = e.delta === null ? '' : ` <b>${formatDelta(e.delta)}</b>`;
      const label = e.type === 'split' ? `Sector ${e.sector + 1}` : e.isBest ? 'New best lap' : `Lap ${e.lap}`;
      this.flash('message', `${label} <span>${formatTime(e.time)}</span>${delta}`, tone, e.type === 'lap' ? 4500 : 2500);
    }
  }

  /** Shows the item slots. Null hides them, for races without items. */
  setItems(held: readonly (HeldItem | null)[] | null): void {
    this.el.items.hidden = held === null;
    held?.forEach((item, i) => {
      const slot = this.el.items.children[i];
      slot.innerHTML = `<div>${item ? ITEM_ICONS[item] : ''}</div><kbd>${ITEM_KEYS[i]}</kbd> ${item ? ITEM_NAMES[item] : 'Empty'}`;
      slot.classList.toggle('ready', item !== null);
    });
  }

  setWarning(text: string): void {
    if (this.el.warning.textContent !== text) this.el.warning.textContent = text;
  }

  /** Plain text: it may contain other players' names. */
  notice(text: string, tone: '' | 'faster' | 'slower' = '', duration = 1200): void {
    this.flash('message', escapeHtml(text), tone, duration);
  }

  clearMessages(): void {
    this.el.count.classList.remove('visible');
    this.el.message.classList.remove('visible');
  }

  private flash(id: string, html: string, tone: string, duration: number): void {
    const e = this.el[id];
    e.innerHTML = html;
    e.className = `${id} ${tone}`;
    void e.offsetWidth; // restart the CSS animation
    e.classList.add('visible');
    window.clearTimeout(this.timers[id]);
    this.timers[id] = window.setTimeout(() => e.classList.remove('visible'), duration);
  }

  /** The map is seen from above with +Z up, so X is flipped. */
  private drawMap(path: TrackPath): SVGCircleElement {
    const points = path.samples.filter((_, i) => i % 3 === 0).map((s) => [-s.x, -s.z]);
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const pad = 22;
    const [x0, y0] = [Math.min(...xs) - pad, Math.min(...ys) - pad];
    const map = this.el.map;
    map.setAttribute('viewBox', `${x0} ${y0} ${Math.max(...xs) + pad - x0} ${Math.max(...ys) + pad - y0}`);
    const d = `M${points.map((p) => p.map((v) => v.toFixed(1)).join(' ')).join('L')}Z`;
    const s = path.at(0);
    const w = 14;
    const { boxFrom, boxTo } = path.config.pit;
    const box = [boxFrom, boxTo].map((m) => path.at(Math.round(m / path.spacing))).map((p) => `${-p.x - p.rx * 17} ${-p.z - p.rz * 17}`);
    map.innerHTML = `<path class="edge" d="${d}"/><path class="road" d="${d}"/><path class="pit-box" d="M${box.join('L')}"/>
      <path class="line" d="M${-s.x - s.rx * w} ${-s.z - s.rz * w}L${-s.x + s.rx * w} ${-s.z + s.rz * w}"/>
      <g data-id="rivals"></g><circle class="self" r="10"/>`;
    this.el.rivals = map.querySelector('g') as unknown as HTMLElement;
    return map.querySelector('.self')!;
  }
}
