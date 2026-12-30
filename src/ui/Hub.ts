import { ARENA_ID, ARENA_NAME, TEAMS } from '../config/arena';
import { BOT_LEVELS, MAX_BOTS, type BotLevel } from '../config/bots';
import { CUP_LENGTHS } from '../config/cup';
import { paintOf } from '../config/garage';
import type { GraphicsPreset } from '../config/graphics';
import { MAX_NAME_LENGTH, MAX_PLAYERS, RACE_LAPS, toCss } from '../config/players';
import { findTrack, TRACKS } from '../config/track';
import { VILLAGE_NAME } from '../config/village';
import type { PlayerInfo, RoomInfo } from '../net/protocol';
import { leaders } from '../race/cup';
import { isSoloMode, modeOf, MODES, type Mode } from '../race/modeChoice';
import { ordinal, rank, rankByScore } from '../race/standings';
import { Chat } from './Chat';
import { formatPoints, formatTime } from './format';
import { GraphicsPicker } from './GraphicsPicker';
import { TrackPicker } from './TrackPicker';

const NAME_KEY = 'player-name';

/** What the host can choose for a race. */
export interface RaceSetup {
  bots: number;
  level: BotLevel;
  cup: number;
  items: boolean;
}

export interface DriftResult {
  name: string;
  color: string;
  me: boolean;
  points: number;
}

export interface HubState {
  mode: Mode;
  trackId: string;
  best: number | undefined;
  bestDrift: number | null;
  /** Best first, right after a drift contest. */
  driftResults: DriftResult[] | null;
  /** Used until there is a room, which then has its own settings. */
  setup: RaceSetup;
  joining: boolean;
  party: { room: RoomInfo; me: PlayerInfo } | null;
}

export interface HubActions {
  setMode(mode: Mode): void;
  setTrack(id: string): void;
  setSetup(setup: RaceSetup): void;
  start(): void;
  garage(): void;
  openRoom(): void;
  join(code: string): void;
  leave(): void;
  changeTeam(): void;
  chat(text: string): void;
  graphics(preset: GraphicsPreset): void;
  sound(): void;
}

const option = (value: string | number, text: string) => `<option value="${value}">${text}</option>`;

const template = `
  <div class="hub">
    <nav class="hub-nav" aria-label="Main menu">
      <div class="modes" role="group" aria-label="Mode">${MODES.map((m) => `<button type="button" data-mode-id="${m.id}">${m.name}</button>`).join('')}</div>
      <button type="button" data-id="garage">Garage</button>
      <button type="button" data-id="settings" aria-expanded="false" aria-controls="hub-settings">Settings</button>
    </nav>
    <section class="hub-settings sheet" id="hub-settings" data-id="settingsSheet" aria-label="Settings" hidden>
      <div data-id="graphics"></div>
      <button type="button" class="quiet" data-id="sound"></button>
      <ul class="keys" data-id="raceKeys">
        <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows to drive</li>
        <li><kbd>Space</kbd> handbrake</li><li><kbd>Shift</kbd> nitro (drift to refill)</li>
        <li><kbd>Q</kbd><kbd>E</kbd> use items</li><li><kbd>R</kbd> restart</li><li><kbd>Esc</kbd> pause</li><li><kbd>M</kbd> sound</li>
      </ul>
      <ul class="keys" data-id="freeKeys">
        <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows to drive</li>
        <li><kbd>Space</kbd> handbrake</li><li><kbd>Shift</kbd> nitro (drift to refill)</li>
        <li><kbd>C</kbd> big map</li><li><kbd>R</kbd> back to the road</li><li><kbd>Esc</kbd> pause</li><li><kbd>M</kbd> sound</li>
      </ul>
      <ul class="keys" data-id="soccerKeys">
        <li><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> or arrows to drive</li>
        <li><kbd>Space</kbd> jump, again in the air to jump higher or flip</li><li><kbd>Shift</kbd> nitro, also to fly</li>
        <li><kbd>E</kbd> handbrake</li><li><kbd>C</kbd> camera</li><li><kbd>R</kbd> restart</li><li><kbd>Esc</kbd> pause</li>
      </ul>
      <ul class="keys touch-keys">
        <li>Left thumb: slide to steer</li><li>Right thumb: gas and brake</li>
        <li>Drift and Nitro keep the gas down too</li><li>Tap an item or the map to use it</li>
      </ul>
    </section>
    <main class="hub-main">
      <h1 data-id="title"></h1>
      <p class="status" data-id="status" role="status"></p>
      <p class="credit" data-id="credit">Map data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a></p>
      <p class="cup" data-id="cupInfo"></p>
      <ol class="results sheet" data-id="results" aria-label="Results"></ol>
      <div class="setup" data-id="setup">
        <label data-id="botsLabel">Bots <select data-id="bots">${Array.from({ length: MAX_BOTS + 1 }, (_, n) => option(n, n ? String(n) : 'Off')).join('')}</select></label>
        <label data-id="levelLabel">Bot skill <select data-id="level">${BOT_LEVELS.map((l) => option(l, l[0].toUpperCase() + l.slice(1))).join('')}</select></label>
        <label data-id="cupLabel">Championship <select data-id="cup">${CUP_LENGTHS.map((n) => option(n, n ? `${n} rounds` : 'Off')).join('')}</select></label>
        <label data-id="itemsLabel">Item boxes <select data-id="items">${option('on', 'On')}${option('off', 'Off')}</select></label>
      </div>
    </main>
    <aside class="hub-party sheet" aria-label="Party">
      <header><h2>Party</h2><span data-id="count"></span></header>
      <ol class="party" data-id="party"></ol>
      <form class="join" data-id="alone" autocomplete="off">
        <label>Your name <input data-id="name" maxlength="${MAX_NAME_LENGTH}" placeholder="Driver" /></label>
        <button type="button" data-id="open">Invite friends</button>
        <div class="code-row">
          <input data-id="code" class="code" maxlength="4" placeholder="Room code" aria-label="Room code of a friend" />
          <button type="submit" class="quiet" data-id="join">Join</button>
        </div>
        <p class="problem" data-id="problem" role="alert"></p>
      </form>
      <div class="together" data-id="together">
        <div class="invite">
          <div>Room code <strong data-id="roomCode"></strong></div>
          <button type="button" data-id="copy">Copy invite link</button>
        </div>
        <p class="hint" data-id="localHint">This link only works on this computer. Friends need the address where the game is hosted.</p>
        <div data-id="chat"></div>
        <div class="row">
          <button type="button" class="quiet" data-id="team"></button>
          <button type="button" class="quiet" data-id="leave">Leave room</button>
        </div>
      </div>
    </aside>
    <div class="hub-maps" data-id="maps"></div>
    <button type="button" class="go" data-id="start"></button>
  </div>`;

/** The main menu: what to play, with whom, and the results. Also the lobby of a room. */
export class Hub {
  readonly chat: Chat;
  private readonly el: Record<string, HTMLElement> = {};
  private readonly modes: HTMLButtonElement[];
  private readonly picker: TrackPicker;
  private readonly graphics: GraphicsPicker;
  private readonly name: HTMLInputElement;
  private readonly code: HTMLInputElement;
  private link = '';

  constructor(private readonly root: HTMLElement, actions: HubActions) {
    const holder = document.createElement('div');
    holder.innerHTML = template;
    holder.querySelectorAll<HTMLElement>('[data-id]').forEach((e) => (this.el[e.dataset.id!] = e));
    root.append(...holder.children);
    const { el } = this;
    this.modes = [...root.querySelectorAll<HTMLButtonElement>('[data-mode-id]')];
    for (const button of this.modes) this.onClick(button, () => actions.setMode(button.dataset.modeId as Mode));
    this.picker = new TrackPicker(actions.setTrack);
    el.maps.append(this.picker.element);
    this.graphics = new GraphicsPicker(actions.graphics);
    el.graphics.replaceWith(this.graphics.element);
    this.chat = new Chat(actions.chat);
    el.chat.replaceWith(this.chat.element);

    this.onClick(el.start, actions.start);
    this.onClick(el.garage, actions.garage);
    this.onClick(el.sound, actions.sound);
    this.onClick(el.team, actions.changeTeam);
    this.onClick(el.leave, actions.leave);
    this.onClick(el.copy, () => void this.copyLink());
    this.onClick(el.open, () => {
      this.setProblem('');
      actions.openRoom();
    });
    this.onClick(el.settings, () => this.showSettings(el.settingsSheet.hidden === true));
    root.addEventListener('pointerdown', (e) => {
      const inside = e.target instanceof Node && (el.settingsSheet.contains(e.target) || el.settings.contains(e.target));
      if (!inside) this.showSettings(false);
    });

    this.name = el.name as HTMLInputElement;
    this.code = el.code as HTMLInputElement;
    this.name.value = readName();
    this.name.addEventListener('change', () => saveName(this.name.value.trim()));
    el.alone.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = this.code.value.trim();
      saveName(this.name.value.trim());
      if (!code) {
        // Enter in the name box is not a wish to join
        if (document.activeElement === this.name) this.name.blur();
        else this.setProblem('Type the 4 letters your friend sees next to "Room code".');
        return;
      }
      this.setProblem('');
      actions.join(code);
    });
    const [bots, level, cup, items] = [el.bots, el.level, el.cup, el.items] as HTMLSelectElement[];
    for (const select of [bots, level, cup, items]) {
      select.addEventListener('change', () => {
        select.blur();
        actions.setSetup({ bots: Number(bots.value), level: level.value as BotLevel, cup: Number(cup.value), items: items.value === 'on' });
      });
    }
    el.localHint.hidden = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  }

  /** The name used last time. */
  get playerName(): string {
    return this.name.value.trim() || 'Driver';
  }

  /** Somebody opened an invite link. */
  invite(code: string): void {
    this.code.value = code;
    requestAnimationFrame(() => (this.name.value ? this.el.join : this.name).focus());
  }

  setProblem(text: string): void {
    this.el.problem.textContent = text;
  }

  setGraphics(preset: GraphicsPreset): void {
    this.graphics.show(preset);
  }

  setSound(muted: boolean): void {
    this.el.sound.textContent = muted ? 'Turn sound on' : 'Turn sound off';
  }

  /** Closes the settings. Returns false if they were not open. */
  closeSettings(): boolean {
    const open = !this.el.settingsSheet.hidden;
    this.showSettings(false);
    return open;
  }

  show(state: HubState): void {
    const { el } = this;
    const { mode, trackId, party, joining } = state;
    const room = party?.room;
    const isHost = !party || party.room.hostId === party.me.id;
    const busy = room?.phase === 'racing';
    const canChange = isHost && !busy && !joining;
    const soccer = mode === 'soccer';
    const free = mode === 'free';

    this.root.dataset.theme = soccer ? 'arena' : free ? 'village' : (findTrack(trackId) ?? TRACKS[0]).theme;
    for (const button of this.modes) {
      const id = button.dataset.modeId as Mode;
      button.setAttribute('aria-pressed', String(id === mode));
      button.disabled = !canChange || (party !== null && isSoloMode(id));
      button.title = party && isSoloMode(id) ? 'You drive this alone. Leave the room first.' : '';
    }
    el.raceKeys.hidden = soccer || free;
    el.freeKeys.hidden = !free;
    el.credit.hidden = !free;
    el.soccerKeys.hidden = !soccer;
    el.maps.hidden = soccer || free;
    this.picker.select(trackId, canChange);

    const setup: RaceSetup = room ? { bots: room.bots.count, level: room.bots.level, cup: room.cup.rounds, items: room.items } : state.setup;
    el.setup.hidden = !canChange || (!party && mode !== 'race' && mode !== 'drift');
    (el.bots as HTMLSelectElement).value = String(setup.bots);
    (el.level as HTMLSelectElement).value = setup.level;
    (el.cup as HTMLSelectElement).value = String(setup.cup);
    (el.items as HTMLSelectElement).value = setup.items ? 'on' : 'off';
    el.levelLabel.hidden = setup.bots === 0;
    el.itemsLabel.hidden = soccer || mode === 'drift';
    el.cupLabel.hidden = mode === 'drift' && !party;

    if (party) this.describeRoom(party.room, party.me);
    else this.describeSolo(state);

    el.alone.hidden = party !== null;
    el.together.hidden = party === null;
    (el.open as HTMLButtonElement).disabled = (el.join as HTMLButtonElement).disabled = joining;
    this.showParty(party);

    const start = el.start as HTMLButtonElement;
    const host = room?.players.find((p) => p.id === room.hostId)?.name ?? 'the host';
    start.disabled = !canChange;
    if (joining) start.textContent = 'Connecting';
    else if (busy) start.textContent = soccer ? 'Match is on' : mode === 'drift' ? 'Drift is on' : 'Race is on';
    else if (!isHost) start.textContent = `Waiting for ${host}`;
    else if (room?.phase === 'results') start.textContent = soccer ? 'Play again' : mode === 'drift' ? 'Drift again' : 'Race again';
    else start.textContent = soccer ? 'Kick off' : mode === 'race' ? 'Start race' : mode === 'drift' ? (state.driftResults ? 'Drift again' : 'Start drifting') : 'Start driving';
    if (!party && !joining) {
      const key = document.createElement('kbd');
      key.textContent = 'Enter';
      start.append(key);
    }
  }

  private describeSolo(state: HubState): void {
    const { mode, trackId, best, bestDrift, setup, driftResults } = state;
    const track = findTrack(trackId) ?? TRACKS[0];
    this.el.cupInfo.hidden = true;
    this.el.results.hidden = driftResults === null;
    if (driftResults) return this.showDriftResults(driftResults, track.name, bestDrift);
    this.el.title.textContent = mode === 'soccer' ? ARENA_NAME : mode === 'free' ? VILLAGE_NAME : track.name;
    this.el.status.textContent =
      mode === 'soccer' ? 'Drive the ball into the orange goal. Alone, you play one bot for 3 minutes.'
      : mode === 'free' ? 'Drive wherever you like in the real streets of the village. No laps and no clock.'
      : mode === 'race' ? `${RACE_LAPS} laps against bots. Invite friends to race them too.`
      : mode === 'drift' ? `${setup.bots > 0 ? `${RACE_LAPS} laps against bots, and the most points win. ` : ''}Tap the handbrake in a corner, then hold the slide with the throttle. ${bestDrift === null ? 'Hitting a rail loses the drift.' : `Your best lap is ${formatPoints(bestDrift)} points.`}`
      : best === undefined ? 'Set your first lap time. Slow down in the blue pit box to repair damage.' : `Your best lap is ${formatTime(best)}. Beat it.`;
  }

  private showDriftResults(results: DriftResult[], place: string, best: number | null): void {
    const { el } = this;
    el.title.textContent = `You finished ${ordinal(results.findIndex((r) => r.me) + 1)}`;
    el.status.textContent = `${place}, ${RACE_LAPS} laps.${best === null ? '' : ` Your best lap is ${formatPoints(best)} points.`}`;
    el.results.classList.remove('teams');
    el.results.replaceChildren(...results.map((r) => {
      const row = driver(r.name, r.color, formatPoints(r.points));
      row.classList.toggle('me', r.me);
      return row;
    }));
  }

  private describeRoom(room: RoomInfo, me: PlayerInfo): void {
    const { el } = this;
    const { cup } = room;
    const isHost = room.hostId === me.id;
    const soccer = room.trackId === ARENA_ID;
    const place = soccer ? ARENA_NAME : (findTrack(room.trackId)?.name ?? 'Unknown map');
    const drift = modeOf(room) === 'drift';
    const racing = room.players.filter((p) => p.racing);
    // The host may already have picked the next map, so results go by what was played
    const wasSoccer = room.phase === 'lobby' ? soccer : room.match !== null;
    const wasDrift = room.phase === 'racing' ? drift : racing.some((p) => p.score !== null);
    const racers = wasDrift ? rankByScore(racing) : rank(racing.map((player) => ({ player, finish: player.finish, progress: 0 }))).map((r) => r.player);
    const myPlace = ordinal(racers.findIndex((p) => p.id === me.id) + 1);
    const cupOver = cup.rounds > 0 && cup.played >= cup.rounds && room.phase !== 'racing';
    const winners = cupOver ? leaders(room.players) : [];

    let title = place;
    if (wasSoccer && room.phase === 'results' && room.match) {
      const [a, b] = room.match.score;
      title = a === b ? `Draw ${a}-${b}` : `${TEAMS[a > b ? 0 : 1].name} wins ${Math.max(a, b)}-${Math.min(a, b)}`;
    } else if (wasDrift && me.score !== null) {
      // Somebody still driving may score more
      title = room.phase === 'racing' ? `You scored ${formatPoints(me.score)}` : `You finished ${myPlace}`;
    } else if (!wasSoccer && me.finish !== null) title = `You finished ${myPlace}`;
    const next = `${room.phase === 'results' ? `Next: ${place}, ` : ''}${soccer ? '3 minutes' : `${room.laps} laps${drift ? ' of drifting, and the most points win' : room.items ? ' with item boxes' : ''}`}`;
    let status = room.phase === 'racing'
      ? me.racing ? 'Waiting for the others to finish.' : `A ${soccer ? 'match' : drift ? 'drift contest' : 'race'} is on. You are in the next one.`
      : isHost ? `${next}. Start when everyone is in.` : `${next}. The host starts.`;
    if (winners.length > 0) {
      if (title !== place) status = `${title}. ${status}`;
      title = winners.length > 1
        ? `${winners.map((p) => p.name).join(' and ')} share the championship`
        : winners[0].id === me.id ? 'You win the championship' : `${winners[0].name} wins the championship`;
    }
    el.title.textContent = title;
    el.status.textContent = status;
    el.cupInfo.hidden = cup.rounds === 0;
    el.cupInfo.textContent = cupOver
      ? 'Championship over. The next start begins a new one.'
      : room.phase === 'results' ? `Championship: ${cup.played} of ${cup.rounds} rounds done` : `Championship: round ${cup.played + 1} of ${cup.rounds}`;

    el.results.hidden = room.phase === 'lobby';
    if (room.phase === 'lobby') return;
    // Places only make sense for a race
    el.results.classList.toggle('teams', wasSoccer && !cupOver);
    const byTeam = room.players.filter((p) => p.racing).sort((a, b) => a.team - b.team || b.goals - a.goals);
    const order = cupOver ? [...room.players].sort((a, b) => b.points - a.points) : wasSoccer ? byTeam : racers;
    el.results.replaceChildren(...order.map((p) => {
      const detail = !p.racing ? '' : wasSoccer ? `${p.goals} ${p.goals === 1 ? 'goal' : 'goals'}`
        : wasDrift ? (p.score !== null ? formatPoints(p.score) : 'Drifting')
        : p.finish !== null ? formatTime(p.finish) : room.phase === 'racing' ? 'Racing' : 'Did not finish';
      const row = driver(p.name, wasSoccer ? TEAMS[p.team].css : toCss(paintOf(p)), detail);
      row.classList.toggle('me', p.id === me.id);
      if (cup.rounds > 0) row.append(cell('em', room.phase === 'results' && p.gained > 0 ? `+${p.gained}` : ''), cell('strong', `${p.points} pts`));
      return row;
    }));
  }

  private showParty(party: HubState['party']): void {
    const { el } = this;
    el.count.textContent = party ? `${party.room.players.length} of ${MAX_PLAYERS}` : '';
    el.party.hidden = party === null;
    if (!party) return;
    const { room, me } = party;
    const soccer = room.trackId === ARENA_ID;
    // In the order of the cars on the grid
    const players = partyOrder(room, me);
    el.party.replaceChildren(...players.map((p) => {
      const role = p.bot ? `${room.bots.level} bot` : [p.id === me.id ? 'you' : '', p.id === room.hostId ? 'host' : ''].filter(Boolean).join(', ');
      return driver(p.name, soccer ? TEAMS[p.team].css : toCss(paintOf(p)), role);
    }));
    el.roomCode.textContent = room.code;
    this.link = `${location.origin}${location.pathname}?room=${room.code}`;
    el.team.hidden = !soccer || room.phase === 'racing';
    el.team.textContent = `Join ${TEAMS[me.team ? 0 : 1].name.toLowerCase()} team`;
  }

  private showSettings(open: boolean): void {
    this.el.settingsSheet.hidden = !open;
    this.el.settings.setAttribute('aria-expanded', String(open));
  }

  /** Lets go of the button after a click, so Space and Enter do not press it again while driving. */
  private onClick(button: HTMLElement, action: () => void): void {
    button.addEventListener('click', () => {
      button.blur();
      action();
    });
  }

  private async copyLink(): Promise<void> {
    const { copy } = this.el;
    try {
      await navigator.clipboard.writeText(this.link);
      copy.textContent = 'Link copied';
      window.setTimeout(() => (copy.textContent = 'Copy invite link'), 1800);
    } catch {
      // Not allowed on plain http addresses
      window.prompt('Copy this link and send it to your friends:', this.link);
    }
  }
}

/** The player first, then friends, then bots. */
export const partyOrder = ({ players }: RoomInfo, me: PlayerInfo): PlayerInfo[] =>
  [me, ...players.filter((p) => p.id !== me.id && !p.bot), ...players.filter((p) => p.bot)];

function cell(tag: string, text: string): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  return e;
}

/** Names come from other players, so they are only ever set as text. */
function driver(name: string, color: string, detail: string): HTMLLIElement {
  const row = document.createElement('li');
  const swatch = document.createElement('i');
  swatch.style.background = color;
  row.append(swatch, cell('span', name), cell('b', detail));
  return row;
}

function readName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Not remembered; harmless
  }
}
