import { BOT_LEVELS, MAX_BOTS, type BotLevel } from '../config/bots';
import { CUP_LENGTHS } from '../config/cup';
import { paintOf } from '../config/garage';
import { MAX_NAME_LENGTH, toCss } from '../config/players';
import { ARENA_ID, ARENA_NAME, TEAMS } from '../config/arena';
import { findTrack } from '../config/track';
import type { PlayerInfo, RoomInfo } from '../net/protocol';
import { leaders } from '../race/cup';
import { ordinal, rank } from '../race/standings';
import { formatTime } from './format';
import { TrackPicker } from './TrackPicker';

const NAME_KEY = 'player-name';

const template = `
  <section class="menu online-menu">
    <h2>Play online</h2>
    <form data-id="form" autocomplete="off">
      <label>Your name <input data-id="name" maxlength="${MAX_NAME_LENGTH}" required /></label>
      <label>Room code <input data-id="code" class="code" maxlength="4" placeholder="Leave empty to create a room" /></label>
      <p class="problem" data-id="problem" role="alert"></p>
      <button data-id="join" type="submit">Create room</button>
    </form>
    <button data-id="back" class="quiet">Back</button>
  </section>
  <section class="menu lobby-menu">
    <h2 data-id="title"></h2>
    <p data-id="status" role="status"></p>
    <p class="cup" data-id="cupInfo"></p>
    <div class="sides">
    <ol class="players" data-id="players"></ol>
    <div>
    <div data-id="tracks"></div>
    <div class="options">
      <label class="check" data-id="botsLabel">Bots
        <select data-id="bots">${Array.from({ length: MAX_BOTS + 1 }, (_, n) => `<option value="${n}">${n || 'Off'}</option>`).join('')}</select>
        <select data-id="botLevel" aria-label="Bot difficulty">${BOT_LEVELS.map((l) => `<option value="${l}">${l[0].toUpperCase()}${l.slice(1)}</option>`).join('')}</select>
      </label>
      <label class="check" data-id="cupLabel">Championship
        <select data-id="cup">${CUP_LENGTHS.map((n) => `<option value="${n}">${n ? `${n} rounds` : 'Off'}</option>`).join('')}</select>
      </label>
      <label class="check" data-id="itemsLabel"><input type="checkbox" data-id="items" /> Item boxes</label>
    </div>
    <p class="hint" data-id="itemsHint">Yellow gives one item. Blue fills both slots. Red gives a strong item, but may blow up. Use items with <kbd>E</kbd> and <kbd>Q</kbd>.</p>
    <div class="invite">
      <label>Invite link <input data-id="link" readonly /></label>
      <button data-id="copy" class="quiet">Copy</button>
    </div>
    <p class="hint" data-id="localHint">This link only works on this computer. Friends need the address where the game is hosted.</p>
    </div>
    </div>
    <div class="actions">
      <button data-id="startRace">Start race</button>
      <button data-id="team" class="quiet">Change team</button>
      <button data-id="lobbyGarage" class="quiet">Garage</button>
      <button data-id="leaveRoom" class="quiet">Leave room</button>
    </div>
  </section>`;

export interface OnlineActions {
  join(name: string, code: string | undefined): void;
  back(): void;
  setTrack(id: string): void;
  setItems(on: boolean): void;
  setCup(rounds: number): void;
  setBots(count: number, level: BotLevel): void;
  startRace(): void;
  changeTeam(): void;
  garage(): void;
  leave(): void;
}

/** Screens for joining a room, waiting in it, and seeing the results. */
export class OnlineMenu {
  private readonly el: Record<string, HTMLElement> = {};
  private readonly name: HTMLInputElement;
  private readonly code: HTMLInputElement;
  private readonly link: HTMLInputElement;
  private readonly items: HTMLInputElement;
  private readonly picker: TrackPicker;

  constructor(root: HTMLElement, actions: OnlineActions) {
    const holder = document.createElement('div');
    holder.innerHTML = template;
    holder.querySelectorAll<HTMLElement>('[data-id]').forEach((e) => (this.el[e.dataset.id!] = e));
    root.append(...holder.children);
    this.name = this.el.name as HTMLInputElement;
    this.code = this.el.code as HTMLInputElement;
    this.link = this.el.link as HTMLInputElement;

    this.name.value = readName();
    this.code.addEventListener('input', () => this.updateJoinButton());
    this.el.form.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = this.name.value.trim();
      saveName(name);
      this.setProblem('');
      this.setBusy(true);
      actions.join(name, this.code.value.trim() || undefined);
    });
    this.el.back.addEventListener('click', actions.back);
    this.el.startRace.addEventListener('click', () => {
      this.el.startRace.blur();
      actions.startRace();
    });
    this.el.team.addEventListener('click', actions.changeTeam);
    this.el.lobbyGarage.addEventListener('click', actions.garage);
    this.items = this.el.items as HTMLInputElement;
    this.items.addEventListener('change', () => actions.setItems(this.items.checked));
    const [bots, level] = [this.el.bots, this.el.botLevel] as HTMLSelectElement[];
    for (const select of [bots, level]) select.addEventListener('change', () => actions.setBots(Number(bots.value), level.value as BotLevel));
    this.el.cup.addEventListener('change', () => actions.setCup(Number((this.el.cup as HTMLSelectElement).value)));
    this.picker = new TrackPicker(actions.setTrack);
    this.el.tracks.replaceWith(this.picker.element);
    this.el.leaveRoom.addEventListener('click', actions.leave);
    this.el.copy.addEventListener('click', () => void this.copyLink());
    this.el.localHint.hidden = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  }

  /** The name used last time. */
  get playerName(): string {
    return this.name.value.trim() || 'Driver';
  }

  /** Prepares the join screen. */
  open(code = this.code.value, problem = ''): void {
    this.code.value = code;
    this.setBusy(false);
    this.updateJoinButton();
    this.setProblem(problem);
    // Wait until the screen is visible
    requestAnimationFrame(() => this.name.focus());
  }

  showRoom(room: RoomInfo, me: PlayerInfo): void {
    const isHost = room.hostId === me.id;
    const host = room.players.find((p) => p.id === room.hostId)?.name ?? 'the host';
    const racers = rank(room.players.filter((p) => p.racing).map((player) => ({ player, finish: player.finish, progress: 0 })));
    const waiting = room.players.filter((p) => !p.racing);
    const place = racers.findIndex((r) => r.player.id === me.id) + 1;

    const ballGame = room.trackId === ARENA_ID;
    const length = ballGame
      ? `${ARENA_NAME}, 3 minutes`
      : `${findTrack(room.trackId)?.name ?? 'Unknown map'}, ${room.laps} laps${isHost || !room.items ? '' : ' with item boxes'}`;
    this.picker.select(room.trackId);
    this.picker.element.hidden = !isHost || room.phase === 'racing';
    this.items.checked = room.items;
    this.el.itemsLabel.hidden = ballGame || !isHost || room.phase === 'racing';
    this.el.itemsHint.hidden = ballGame || !room.items || room.phase !== 'lobby';

    this.el.lobbyGarage.hidden = room.phase === 'racing';
    this.el.team.hidden = !ballGame || room.phase === 'racing';
    this.el.team.textContent = `Move to the ${TEAMS[me.team ? 0 : 1].name.toLowerCase()} team`;

    // The host may already have picked the next map, so results go by what was played
    const wasBallGame = room.phase === 'lobby' ? ballGame : room.match !== null;
    const { cup } = room;
    const cupOver = cup.rounds > 0 && cup.played >= cup.rounds && room.phase !== 'racing';
    const winners = cupOver ? leaders(room.players) : [];

    let title = `Room ${room.code}`;
    if (wasBallGame && room.phase === 'results' && room.match) {
      const [a, b] = room.match.score;
      title = a === b ? `Draw ${a}-${b}` : `${TEAMS[a > b ? 0 : 1].name} wins ${Math.max(a, b)}-${Math.min(a, b)}`;
    } else if (!wasBallGame && me.finish !== null) title = `You finished ${ordinal(place)}`;
    let status =
      room.phase === 'racing'
        ? me.racing ? 'Waiting for the others to finish.' : `A ${ballGame ? 'match' : 'race'} is on. You are in the next one.`
        : isHost ? `${length}. Start when everyone is in.` : `${length}. Waiting for ${host} to start.`;
    if (winners.length > 0) {
      status = `${title}. ${status}`;
      title = winners.length > 1
        ? `${winners.map((p) => p.name).join(' and ')} share the championship`
        : winners[0].id === me.id ? 'You win the championship' : `${winners[0].name} wins the championship`;
    }
    this.el.title.textContent = title;
    this.el.title.classList.toggle('champion', winners.length > 0);
    this.el.status.textContent = status;

    this.el.cupInfo.hidden = cup.rounds === 0;
    this.el.cupInfo.textContent = cupOver
      ? 'Championship over. The next start begins a new one.'
      : room.phase === 'results' ? `Championship: ${cup.played} of ${cup.rounds} rounds done` : `Championship: round ${cup.played + 1} of ${cup.rounds}`;
    this.el.botsLabel.hidden = this.el.cupLabel.hidden = !isHost || room.phase === 'racing';
    (this.el.bots as HTMLSelectElement).value = String(room.bots.count);
    (this.el.botLevel as HTMLSelectElement).value = room.bots.level;
    this.el.botLevel.hidden = room.bots.count === 0;
    (this.el.cup as HTMLSelectElement).value = String(cup.rounds);

    const showResults = room.phase !== 'lobby';
    const byTeam = [...room.players].sort((a, b) => a.team - b.team || b.goals - a.goals);
    const byResult = [...racers.map((r) => r.player), ...waiting];
    const byPoints = [...room.players].sort((a, b) => b.points - a.points);
    const order = cupOver || (!wasBallGame && room.phase === 'lobby') ? byPoints : wasBallGame ? byTeam : byResult;
    this.el.players.replaceChildren(
      ...order.map((p) => {
        const row = document.createElement('li');
        const cell = (tag: string, text: string, className = '') => {
          const e = document.createElement(tag);
          e.textContent = text;
          e.className = className;
          return e;
        };
        const swatch = document.createElement('i');
        swatch.style.background = wasBallGame ? TEAMS[p.team].css : toCss(paintOf(p));
        let detail = p.id === room.hostId ? 'Host' : '';
        if (showResults && p.racing) {
          if (wasBallGame) detail = `${p.goals} ${p.goals === 1 ? 'goal' : 'goals'}`;
          else detail = p.finish !== null ? formatTime(p.finish) : room.phase === 'racing' ? 'Racing' : 'Did not finish';
        }
        row.append(swatch, cell('span', p.name + (p.id === me.id ? ' (you)' : p.bot ? ` (${room.bots.level} bot)` : '')), cell('b', detail));
        if (cup.rounds > 0 && (cup.played > 0 || p.points > 0)) {
          row.append(cell('em', room.phase === 'results' && p.gained > 0 ? `+${p.gained}` : ''), cell('strong', `${p.points} pts`));
        }
        return row;
      }),
    );

    this.link.value = `${location.origin}${location.pathname}?room=${room.code}`;
    this.el.startRace.hidden = !isHost || room.phase === 'racing';
    this.el.startRace.textContent = ballGame ? (room.phase === 'results' ? 'Play again' : 'Start match') : room.phase === 'results' ? 'Race again' : 'Start race';
  }

  private async copyLink(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.link.value);
      this.el.copy.textContent = 'Copied';
      window.setTimeout(() => (this.el.copy.textContent = 'Copy'), 1500);
    } catch {
      // Not allowed on plain http addresses: select it, so Ctrl+C works.
      this.link.focus();
      this.link.select();
    }
  }

  private updateJoinButton(): void {
    this.el.join.textContent = this.code.value.trim() ? 'Join room' : 'Create room';
  }

  private setProblem(text: string): void {
    this.el.problem.textContent = text;
  }

  private setBusy(busy: boolean): void {
    (this.el.join as HTMLButtonElement).disabled = busy;
  }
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
