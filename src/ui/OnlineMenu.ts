import { cssColor, MAX_NAME_LENGTH } from '../config/players';
import { ARENA_ID, ARENA_NAME, TEAMS } from '../config/arena';
import { findTrack } from '../config/track';
import type { PlayerInfo, RoomInfo } from '../net/protocol';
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
    <ol class="players" data-id="players"></ol>
    <div class="invite">
      <label>Invite link <input data-id="link" readonly /></label>
      <button data-id="copy" class="quiet">Copy</button>
    </div>
    <p class="hint" data-id="localHint">This link only works on this computer. Friends need the address where the game is hosted.</p>
    <div data-id="tracks"></div>
    <label class="check" data-id="itemsLabel"><input type="checkbox" data-id="items" /> Item boxes</label>
    <p class="hint" data-id="itemsHint">Yellow gives one item. Blue fills both slots. Red gives a strong item, but may blow up. Use items with <kbd>E</kbd> and <kbd>Q</kbd>.</p>
    <div class="actions">
      <button data-id="startRace">Start race</button>
      <button data-id="team" class="quiet">Change team</button>
      <button data-id="leaveRoom" class="quiet">Leave room</button>
    </div>
  </section>`;

export interface OnlineActions {
  join(name: string, code: string | undefined): void;
  back(): void;
  setTrack(id: string): void;
  setItems(on: boolean): void;
  startRace(): void;
  changeTeam(): void;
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
    this.items = this.el.items as HTMLInputElement;
    this.items.addEventListener('change', () => actions.setItems(this.items.checked));
    this.picker = new TrackPicker(actions.setTrack);
    this.el.tracks.replaceWith(this.picker.element);
    this.el.leaveRoom.addEventListener('click', actions.leave);
    this.el.copy.addEventListener('click', () => void this.copyLink());
    this.el.localHint.hidden = !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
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

    this.el.team.hidden = !ballGame || room.phase === 'racing';
    this.el.team.textContent = `Move to the ${TEAMS[me.team ? 0 : 1].name.toLowerCase()} team`;

    // The result stays up until the host picks another map
    const score = ballGame && room.phase === 'results' ? room.match?.score : undefined;
    const result = score && (score[0] === score[1] ? `Draw ${score[0]}-${score[1]}` : `${TEAMS[score[0] > score[1] ? 0 : 1].name} wins ${Math.max(...score)}-${Math.min(...score)}`);
    this.el.title.textContent = result ?? (ballGame ? `Room ${room.code}` : me.finish !== null ? `You finished ${ordinal(place)}` : `Room ${room.code}`);
    this.el.status.textContent =
      room.phase === 'racing'
        ? me.racing ? 'Waiting for the others to finish.' : `A ${ballGame ? 'match' : 'race'} is on. You are in the next one.`
        : isHost ? `${length}. Start when everyone is in.` : `${length}. Waiting for ${host} to start.`;

    const showTimes = room.phase !== 'lobby';
    this.el.players.replaceChildren(
      ...(ballGame ? [...room.players].sort((a, b) => a.team - b.team || b.goals - a.goals) : [...racers.map((r) => r.player), ...waiting]).map((p) => {
        const row = document.createElement('li');
        const swatch = document.createElement('i');
        swatch.style.background = ballGame ? TEAMS[p.team].css : cssColor(p.slot);
        const name = document.createElement('span');
        name.textContent = p.name + (p.id === me.id ? ' (you)' : '');
        const detail = document.createElement('b');
        if (ballGame && showTimes && p.racing) detail.textContent = `${p.goals} ${p.goals === 1 ? 'goal' : 'goals'}`;
        else if (!ballGame && showTimes && p.racing) {
          detail.textContent = p.finish !== null ? formatTime(p.finish) : room.phase === 'racing' ? 'Racing' : 'Did not finish';
        } else if (p.id === room.hostId) detail.textContent = 'Host';
        row.append(swatch, name, detail);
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
