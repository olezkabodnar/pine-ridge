import { randomInt, randomUUID } from 'node:crypto';
import { BOT_LEVELS, BOT_NAMES, MAX_BOTS, type BotLevel } from '../src/config/bots';
import { botLook, cleanLook } from '../src/config/garage';
import { CHAT_HISTORY, CHAT_LIMIT, MAX_CHAT_LENGTH } from '../src/config/chat';
import { CUP_LENGTHS, DEFAULT_CUP_LENGTH } from '../src/config/cup';
import { MAX_NAME_LENGTH, MAX_PLAYERS, RACE_LAPS } from '../src/config/players';
import { Match } from '../src/arena/Match';
import { ARENA_ID, type Team } from '../src/config/arena';
import { findTrack, TRACKS } from '../src/config/track';
import { isBallEvent, isBotStates, isItemEvent, isPackedSnapshot, isScore, scoreOf, type ChatLine, type PlayerInfo, type RoomInfo, type ServerMessage } from '../src/net/protocol';
import { roundPoints } from '../src/race/cup';

/** Letters that are easy to read out: no I, L or O. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 4;
const MAX_ROOMS = 500;
/** After the first car finishes, the rest have this long. */
export const FINISH_WINDOW_MS = 60_000;
/** Longer, because the best drifter is often not the fastest. Then everyone keeps the points they have. */
export const DRIFT_WINDOW_MS = 120_000;

const MATCH_TICK_MS = 100;

export interface Client {
  send(message: ServerMessage): void;
}

interface Room extends RoomInfo {
  clients: Map<string, Client>;
  timer?: ReturnType<typeof setTimeout>;
  /** The last messages, for players who join later. */
  chat: ChatLine[];
  /** Set while a ball game is on. */
  /** Drift points so far, by player. */
  live: Map<string, number>;
  /** Points of players who left, by name, in case they come back. */
  left: Map<string, number>;
  play?: { match: Match; ticker: ReturnType<typeof setInterval> };
}

/** One line of text without invisible characters. */
function cleanText(value: unknown, length: number): string {
  const text = typeof value === 'string' ? value.replace(/[\p{Cc}\p{Cf}\p{Cs}\s]+/gu, ' ').trim() : '';
  return [...text].slice(0, length).join('');
}

const cleanName = (value: unknown) => cleanText(value, MAX_NAME_LENGTH) || 'Driver';

function freeSlot(room: Room): number {
  const taken = new Set(room.players.map((p) => p.slot));
  let slot = 0;
  while (taken.has(slot)) slot++;
  return slot;
}

function smallerTeam(players: readonly PlayerInfo[]): Team {
  const blue = players.filter((p) => p.team === 0).length;
  return blue > players.length - blue ? 1 : 0;
}

/** All rooms on this server. They live in memory and disappear when empty. */
export class Rooms {
  private readonly rooms = new Map<string, Room>();
  private readonly seats = new Map<Client, { room: Room; player: PlayerInfo; chatTimes: number[] }>();

  get count(): number {
    return this.rooms.size;
  }

  /** Handles one parsed message. Anything malformed is ignored. */
  handle(client: Client, message: unknown): void {
    if (typeof message !== 'object' || message === null) return;
    const m = message as Record<string, unknown>;
    if (m.t === 'join') return this.join(client, m.name, m.code, m.look);

    const seat = this.seats.get(client);
    if (!seat) return;
    const { room, player } = seat;
    if (m.t === 'chat') return this.chat(room, player, seat.chatTimes, m.text);
    const isHost = room.hostId === player.id;
    // The host also speaks for the bots
    const actor = m.bot === undefined ? player : isHost ? room.players.find((p) => p.bot && p.id === m.bot) : undefined;
    if (!actor) return;
    if (m.t === 'state' && player.racing && isPackedSnapshot(m.s)) {
      room.live.set(player.id, scoreOf(m.s));
      this.sendToOthers(room, player, { t: 'state', id: player.id, s: m.s });
    } else if (m.t === 'botStates' && isHost && room.phase === 'racing' && isBotStates(m.s)) {
      const bots = new Set(room.players.filter((p) => p.bot).map((p) => p.id));
      const states = m.s.filter(([id]) => bots.has(id));
      for (const [id, s] of states) room.live.set(id, scoreOf(s));
      this.sendToOthers(room, player, { t: 'botStates', s: states });
    } else if (m.t === 'bots' && isHost && room.phase !== 'racing' && BOT_LEVELS.includes(m.level as BotLevel)) {
      if (!Number.isInteger(m.count) || (m.count as number) < 0 || (m.count as number) > MAX_BOTS) return;
      room.bots = { count: m.count as number, level: m.level as BotLevel };
      this.syncBots(room);
      this.broadcastRoom(room);
    } else if (m.t === 'item' && room.items && !room.drift && room.phase === 'racing' && actor.racing && isItemEvent(m.e)) {
      this.sendToOthers(room, player, { t: 'item', id: actor.id, e: m.e });
    } else if (m.t === 'track' && isHost && room.phase !== 'racing' && (m.id === ARENA_ID || findTrack(m.id))) {
      room.trackId = m.id as string;
      this.broadcastRoom(room);
    } else if (m.t === 'ball' && room.play && player.racing && isBallEvent(m.e)) {
      this.sendToOthers(room, player, { t: 'ball', id: player.id, e: m.e });
    } else if (m.t === 'goal' && room.play && player.racing && (m.team === 0 || m.team === 1)) {
      this.goal(room, m.round, m.team, m.by);
    } else if (m.t === 'cup' && isHost && room.phase !== 'racing' && CUP_LENGTHS.includes(m.rounds as number)) {
      room.cup.rounds = m.rounds as number;
      if (m.rounds === 0) this.resetCup(room);
      this.broadcastRoom(room);
    } else if (m.t === 'look' && room.phase !== 'racing') {
      player.look = cleanLook(m.look);
      this.broadcastRoom(room);
    } else if (m.t === 'team' && room.phase !== 'racing') {
      player.team = player.team ? 0 : 1;
      this.syncBots(room);
      this.broadcastRoom(room);
    } else if (m.t === 'items' && isHost && room.phase !== 'racing' && typeof m.on === 'boolean') {
      room.items = m.on;
      this.broadcastRoom(room);
    } else if (m.t === 'drift' && isHost && room.phase !== 'racing' && typeof m.on === 'boolean') {
      room.drift = m.on;
      this.broadcastRoom(room);
    } else if (m.t === 'start' && isHost && room.phase !== 'racing') this.start(room);
    else if (m.t === 'end' && isHost && room.phase === 'racing') this.endRace(room, 'lobby');
    else if (m.t === 'finish' && !room.play && room.phase === 'racing' && actor.racing && actor.finish === null) {
      if (typeof m.time !== 'number' || !(m.time > 0 && m.time < 7200)) return;
      if (room.drift && !isScore(m.score)) return;
      actor.finish = m.time;
      if (room.drift) actor.score = m.score as number;
      room.timer ??= setTimeout(() => this.endRace(room, 'results'), room.drift ? DRIFT_WINDOW_MS : FINISH_WINDOW_MS);
      if (!this.endIfDone(room)) this.broadcastRoom(room);
    }
  }

  private chat(room: Room, { id, name }: PlayerInfo, times: number[], value: unknown): void {
    const text = cleanText(value, MAX_CHAT_LENGTH);
    if (!text) return;
    const now = Date.now();
    while (times.length > 0 && now - times[0] >= CHAT_LIMIT.seconds * 1000) times.shift();
    if (times.length >= CHAT_LIMIT.messages) return;
    times.push(now);
    const line = { id, name, text };
    room.chat.push(line);
    if (room.chat.length > CHAT_HISTORY) room.chat.shift();
    this.broadcast(room, { t: 'chat', lines: [line] });
  }

  leave(client: Client): void {
    const seat = this.seats.get(client);
    if (!seat) return;
    const { room, player } = seat;
    this.seats.delete(client);
    room.clients.delete(player.id);
    room.players = room.players.filter((p) => p !== player);
    if (player.points > 0) room.left.set(player.name, player.points);
    // Somebody in the race should take over the bots
    const humans = room.players.filter((p) => !p.bot);
    const nextHost = humans.find((p) => p.racing) ?? humans[0];
    if (!nextHost) {
      this.stopTimers(room);
      this.rooms.delete(room.code);
      return;
    }
    if (room.hostId === player.id) room.hostId = nextHost.id;
    this.syncBots(room);
    if (!this.endIfDone(room)) this.broadcastRoom(room);
  }

  private join(client: Client, name: unknown, code: unknown, look: unknown): void {
    if (this.seats.has(client)) return;
    let room: Room | undefined;
    if (code === undefined) {
      if (this.rooms.size >= MAX_ROOMS) return client.send({ t: 'error', message: 'The server is full. Try again later.' });
      room = { code: this.newCode(), hostId: '', phase: 'lobby', laps: RACE_LAPS, trackId: TRACKS[0].id, match: null, cup: { rounds: DEFAULT_CUP_LENGTH, played: 0 }, bots: { count: 0, level: 'normal' }, left: new Map(), live: new Map(), chat: [], drift: false, items: true, players: [], clients: new Map() };
      this.rooms.set(room.code, room);
    } else {
      room = this.rooms.get(String(code).trim().toUpperCase());
      if (!room) return client.send({ t: 'error', message: 'No room with that code. Check it with the host.' });
      if (room.players.filter((p) => !p.bot).length >= MAX_PLAYERS) return client.send({ t: 'error', message: 'That room is full.' });
    }
    // Bots make room for real players
    if (room.players.length >= MAX_PLAYERS) this.removeBot(room);
    const humans = room.players.filter((p) => !p.bot);
    const cleaned = cleanName(name);
    const points = room.left.get(cleaned) ?? 0;
    room.left.delete(cleaned);
    const player: PlayerInfo = { id: randomUUID(), name: cleaned, look: cleanLook(look), bot: false, points, gained: 0, slot: freeSlot(room), racing: false, finish: null, score: null, team: smallerTeam(humans), goals: 0 };
    room.hostId ||= player.id;
    room.players.push(player);
    this.syncBots(room);
    room.clients.set(player.id, client);
    this.seats.set(client, { room, player, chatTimes: [] });
    client.send({ t: 'joined', id: player.id });
    this.broadcastRoom(room);
    if (room.chat.length > 0) client.send({ t: 'chat', lines: room.chat });
  }

  /** Adds or removes bots to match the host's wish and the free seats, and shares them out over the teams. */
  private syncBots(room: Room): void {
    if (room.phase === 'racing') return;
    const humans = room.players.filter((p) => !p.bot);
    const wanted = Math.min(room.bots.count, MAX_PLAYERS - humans.length);
    while (room.players.length - humans.length > wanted) this.removeBot(room);
    while (room.players.length - humans.length < wanted) {
      const name = BOT_NAMES.find((n) => !room.players.some((p) => p.bot && p.name === n))!;
      const points = room.left.get(`bot:${name}`) ?? 0;
      room.players.push({ id: randomUUID(), name, look: botLook(BOT_NAMES.indexOf(name)), bot: true, points, gained: 0, slot: freeSlot(room), racing: false, finish: null, score: null, team: 0, goals: 0 });
    }
    // After a match the teams stay as they were, so the result still makes sense
    const sorted = [...humans];
    for (const bot of room.players.filter((p) => p.bot)) {
      if (room.phase === 'lobby' || !bot.racing) bot.team = smallerTeam(sorted);
      sorted.push(bot);
    }
  }

  private removeBot(room: Room): void {
    const bot = room.players.filter((p) => p.bot).at(-1);
    if (!bot) return;
    room.players = room.players.filter((p) => p !== bot);
    if (bot.points > 0) room.left.set(`bot:${bot.name}`, bot.points);
  }

  private resetCup(room: Room): void {
    room.cup.played = 0;
    room.left.clear();
    for (const p of room.players) p.points = p.gained = 0;
  }

  /** Adds championship points, if anybody finished. */
  private award(room: Room): void {
    const { cup, play } = room;
    if (cup.rounds === 0 || (play && !play.match.finished)) return;
    const points = roundPoints(room.players, play ? play.match.info.score : null, room.drift);
    if (points.size === 0) return;
    cup.played++;
    for (const p of room.players) {
      p.gained = points.get(p.id) ?? 0;
      p.points += p.gained;
    }
  }

  private start(room: Room): void {
    if (room.cup.played >= room.cup.rounds) this.resetCup(room);
    for (const p of room.players) p.racing = false;
    this.syncBots(room);
    room.phase = 'racing';
    room.live.clear();
    // The ball game has its own rules
    if (room.trackId === ARENA_ID) room.drift = false;
    for (const p of room.players) Object.assign(p, { racing: true, finish: null, score: null, goals: 0, gained: 0 });
    room.match = null;
    if (room.trackId === ARENA_ID) this.startMatch(room);
    this.broadcastRoom(room);
    this.broadcast(room, { t: 'start' });
  }

  private startMatch(room: Room): void {
    // Nobody should have to play alone against an empty goal
    if (room.players.length > 1 && new Set(room.players.map((p) => p.team)).size === 1) {
      room.players.forEach((p, i) => (p.team = (i % 2) as Team));
    }
    const match = new Match();
    room.match = match.info;
    let last = Date.now();
    const ticker = setInterval(() => {
      const now = Date.now();
      const changed = match.step((now - last) / 1000);
      last = now;
      if (match.finished) this.endRace(room, 'results');
      else if (changed) this.broadcastRoom(room);
    }, MATCH_TICK_MS);
    room.play = { match, ticker };
  }

  /** The first report of a goal counts. */
  private goal(room: Room, round: unknown, team: Team, by: unknown): void {
    const scorer = room.players.find((p) => p.id === by && p.team === team);
    if (typeof round !== 'number' || !room.play?.match.goal(round, team, scorer?.id ?? null)) return;
    if (scorer) scorer.goals++;
    this.broadcastRoom(room);
  }

  private stopTimers(room: Room): void {
    clearTimeout(room.timer);
    clearInterval(room.play?.ticker);
    room.timer = room.play = undefined;
  }

  private endIfDone(room: Room): boolean {
    if (room.phase !== 'racing') return false;
    // Bots do not keep a race going on their own
    const watched = room.players.some((p) => p.racing && !p.bot);
    if (watched && room.players.some((p) => p.racing && p.finish === null)) return false;
    this.endRace(room, 'results');
    return true;
  }

  private endRace(room: Room, phase: 'lobby' | 'results'): void {
    if (phase === 'results' && room.drift) {
      for (const p of room.players) if (p.racing && p.finish === null) p.score = room.live.get(p.id) ?? 0;
    }
    if (phase === 'results') this.award(room);
    this.stopTimers(room);
    room.phase = phase;
    if (phase === 'lobby') for (const p of room.players) Object.assign(p, { racing: false, finish: null, score: null });
    this.syncBots(room);
    this.broadcastRoom(room);
  }

  private broadcastRoom({ clients: _clients, timer: _timer, play: _play, left: _left, live: _live, chat: _chat, ...info }: Room): void {
    const room = this.rooms.get(info.code);
    if (room) this.broadcast(room, { t: 'room', room: info });
  }

  private broadcast(room: Room, message: ServerMessage): void {
    for (const client of room.clients.values()) client.send(message);
  }

  private sendToOthers(room: Room, sender: PlayerInfo, message: ServerMessage): void {
    for (const [id, client] of room.clients) if (id !== sender.id) client.send(message);
  }

  private newCode(): string {
    let code: string;
    do {
      code = Array.from({ length: CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
    } while (this.rooms.has(code));
    return code;
  }
}
