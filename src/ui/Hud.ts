import type { CarState } from '../physics/carPhysics';
import { ZONES, type Damage } from '../physics/damage';
import type { DriftScore } from '../race/DriftScore';
import type { RaceEvent, TimeTrial } from '../race/TimeTrial';
import type { PitStatus } from '../race/Simulation';
import type { MatchInfo } from '../arena/Match';
import { ARENA_NAME } from '../config/arena';
import type { TrackPath } from '../tracks/TrackPath';
import { VILLAGE_NAME } from '../config/village';
import type { VillageMap } from '../village/VillageMap';
import { carConfig } from '../config/car';
import type { GraphicsPreset } from '../config/graphics';
import type { HeldItem } from '../config/items';
import { escapeHtml, formatDelta, formatPoints, formatTime } from './format';
import { GraphicsPicker } from './GraphicsPicker';
import { Chat, type ShownLine } from './Chat';
import { VillageMiniMap } from './VillageMiniMap';
import { ITEM_ICONS, ITEM_NAMES } from './itemIcons';

export type Screen = 'title' | 'garage' | 'lobby' | 'racing' | 'paused';

export interface StandingRow {
  name: string;
  color: string;
  me: boolean;
  /** Only in drift mode, where they decide the order. */
  points?: number;
}

const showPoints = (points: number | null) => (points === null ? '–' : formatPoints(points));

const RPM_LIGHTS = 14;
/** Keys for the item slots, in slot order. */
const ITEM_KEYS = ['E', 'Q'];

const template = `
  <section class="panel times" data-id="times" aria-label="Lap times">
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
  <div data-id="villageMap"></div>
  <section class="panel street" aria-label="Street"><b data-id="street" lang="uk"></b><span data-id="surface"></span></section>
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
  <section class="items" data-id="items" aria-label="Items">${ITEM_KEYS.map((_, i) => `<div class="panel item" data-tap="item${i + 1}"></div>`).join('')}</section>
  <section class="panel dash" aria-label="Speed">
    <div class="rpm" data-id="rpm">${'<i></i>'.repeat(RPM_LIGHTS)}</div>
    <div class="speed"><span data-id="speed">0</span><small>km/h</small><b data-id="gear">1</b></div>
    <div class="nitro">Nitro <div><i data-id="nitro"></i></div></div>
  </section>
  <section class="score" aria-label="Score"><b class="blue" data-id="scoreBlue">0</b><span data-id="clock">3:00</span><b class="orange" data-id="scoreOrange">0</b></section>
  <section class="replay" data-id="replay" hidden><b>Replay</b><span data-id="replayText"></span><span data-id="replaySkip" data-hold="jump"><kbd>Space</kbd> skip</span></section>
  <div class="message" data-id="message" role="status"></div>
  <div class="warning" data-id="warning" role="alert"></div>
  <div class="chain" data-id="chain" hidden><b data-id="chainPoints"></b><span data-id="chainTimes"></span><i data-id="chainHold"></i></div>
  <div class="pit" data-id="pit" role="status"></div>
  <div class="count" data-id="count"></div>
  <div class="chat-toast" data-id="chatToast" role="status"></div>
  <div class="pause">
    <section class="menu pause-menu" aria-labelledby="pause-title">
      <h2 id="pause-title" data-id="pauseTitle">Paused</h2>
      <p data-id="pausePlace"></p>
      <div class="actions">
        <button data-id="resume">Resume <kbd>Esc</kbd></button>
        <button data-id="restart"><span data-id="restartText">Restart</span> <kbd>R</kbd></button>
        <button data-id="toMenu">Main menu</button>
        <button data-id="endRace">End race for everyone</button>
        <button data-id="leaveRace">Leave room</button>
        <button data-id="pauseSound"></button>
      </div>
      <div data-id="pauseGraphics"></div>
      <div data-id="pauseChat"></div>
    </section>
  </div>`;

export class Hud {
  private readonly el: Record<string, HTMLElement> = {};
  private readonly lights: HTMLElement[];
  readonly chat: Chat;
  private readonly graphics: GraphicsPicker;
  private readonly villageMap = new VillageMiniMap();
  private marker!: SVGCircleElement;
  private pitLimit = 0;
  private laps: number | null = null;
  private standingsKey = '';
  private readonly timers: Record<string, number> = {};

  constructor(
    private readonly root: HTMLElement,
    actions: { pickGraphics(preset: GraphicsPreset): void; pauseSound(): void; chat(text: string): void; resume(): void; restart(): void; toMenu(): void; endRace(): void; leaveRace(): void },
  ) {
    root.innerHTML = template;
    root.querySelectorAll<HTMLElement>('[data-id]').forEach((e) => (this.el[e.dataset.id!] = e));
    this.lights = [...this.el.rpm.children] as HTMLElement[];
    this.graphics = new GraphicsPicker(actions.pickGraphics);
    this.el.pauseGraphics.replaceWith(this.graphics.element);
    this.chat = new Chat(actions.chat);
    this.el.pauseChat.replaceWith(this.chat.element);
    this.villageMap.element.dataset.tap = 'camera';
    this.el.villageMap.replaceWith(this.villageMap.element);
    // Blur after a click, so Space and Enter do not press the button again while driving.
    for (const name of ['resume', 'restart', 'toMenu', 'endRace', 'leaveRace', 'pauseSound'] as const) {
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
    this.graphics.show(preset);
  }

  setSound(muted: boolean): void {
    this.el.pauseSound.textContent = muted ? 'Turn sound on' : 'Turn sound off';
  }

  /** Shows a message of another player for a few seconds while driving. */
  chatToast({ name, text }: ShownLine): void {
    const toast = this.el.chatToast;
    toast.textContent = name === null ? text : `${name}: ${text}`;
    toast.classList.add('visible');
    window.clearTimeout(this.timers.chat);
    this.timers.chat = window.setTimeout(() => toast.classList.remove('visible'), 5000);
  }

  /** Switches to the display of free ride. */
  setVillage(map: VillageMap): void {
    this.root.dataset.game = 'village';
    this.el.restartText.textContent = 'Back to the road';
    this.el.pausePlace.textContent = VILLAGE_NAME;
    this.villageMap.setMap(map);
    this.villageMap.toggleBig(false);
  }

  /** Which street the car is on, and what it drives on. */
  setStreet(name: string, surface: string): void {
    this.el.street.textContent = name;
    this.el.surface.textContent = surface;
  }

  updateVillage(x: number, z: number, heading: number): void {
    this.villageMap.update(x, z, heading);
  }

  /** Shows the whole village, or only the streets close by. */
  toggleVillageMap(): void {
    this.villageMap.toggleBig();
  }

  /** Switches to the ball game's display. */
  setArena(): void {
    this.root.dataset.game = 'arena';
    this.el.restartText.textContent = 'Restart';
    this.el.pausePlace.textContent = ARENA_NAME;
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
    this.el.restartText.textContent = 'Restart';
    const { name, pit } = path.config;
    this.el.pausePlace.textContent = name;
    this.pitLimit = Math.round(pit.speedLimit * 3.6);
    this.marker = this.drawMap(path);
  }

  show(screen: Screen, online: boolean): void {
    this.root.dataset.screen = screen;
    this.root.dataset.mode = online ? 'online' : 'solo';
    // An online race cannot be stopped, so do not claim it is.
    this.el.pauseTitle.textContent = online ? 'Menu' : 'Paused';
    if (screen === 'paused') this.chat.toEnd();
  }

  setHost(isHost: boolean): void {
    this.root.dataset.host = String(isHost);
  }

  /** Shows the standings, although nobody else is online. */
  setContest(on: boolean): void {
    this.root.toggleAttribute('data-contest', on);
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
        if (row.points !== undefined) {
          const points = document.createElement('b');
          points.textContent = formatPoints(row.points);
          item.append(points);
        }
        item.classList.toggle('me', row.me);
        return item;
      }),
    );
  }

  setBest(best: number | undefined): void {
    this.el.best.textContent = formatTime(best);
  }

  /** With `drift`, the panel shows points instead of times. */
  update(race: TimeTrial, car: CarState, speed: number, gear: number, rpm: number, position: { x: number; z: number }, drift: DriftScore | null): void {
    this.el.lap.textContent = this.laps ? `${Math.min(race.lap, this.laps)} / ${this.laps}` : String(race.lap);
    this.el.current.textContent = drift ? formatPoints(drift.lapScore) : formatTime(race.lapTime);
    this.el.last.textContent = drift ? showPoints(drift.lastLap) : formatTime(race.lastLap);
    if (drift) this.el.best.textContent = showPoints(drift.best);
    this.el.times.setAttribute('aria-label', drift ? 'Drift score' : 'Lap times');
    this.updateChain(drift);
    this.updateDash(speed, gear, rpm, car);
    this.marker.setAttribute('cx', String(-position.x));
    this.marker.setAttribute('cy', String(-position.z));
  }

  /** The drift that is not banked yet. The bar shows the time left to go on with it. */
  private updateChain(drift: DriftScore | null): void {
    const points = drift?.chain ?? 0;
    this.el.chain.hidden = points === 0;
    if (!drift || points === 0) return;
    this.el.chainPoints.textContent = formatPoints(points);
    this.el.chainTimes.textContent = `×${drift.multiplier}`;
    this.el.chainHold.style.transform = `scaleX(${drift.hold})`;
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
