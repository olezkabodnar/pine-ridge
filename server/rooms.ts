import { randomInt, randomUUID } from 'node:crypto';
import { CUP_LENGTHS, DEFAULT_CUP_LENGTH } from '../src/config/cup';
import { MAX_NAME_LENGTH, MAX_PLAYERS, RACE_LAPS } from '../src/config/players';
import { Match } from '../src/arena/Match';
import { ARENA_ID, type Team } from '../src/config/arena';
import { findTrack, TRACKS } from '../src/config/track';
import { isBallEvent, isItemEvent, isPackedSnapshot, type PlayerInfo, type RoomInfo, type ServerMessage } from '../src/net/protocol';
import { roundPoints } from '../src/race/cup';

/** Letters that are easy to read out: no I, L or O. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 4;
const MAX_ROOMS = 500;
/** After the first car finishes, the rest have this long. */
export const FINISH_WINDOW_MS = 60_000;

const MATCH_TICK_MS = 100;

export interface Client {
  send(message: ServerMessage): void;
}

interface Room extends RoomInfo {
  clients: Map<string, Client>;
  timer?: ReturnType<typeof setTimeout>;
  /** Set while a ball game is on. */
  /** Points of players who left, by name, in case they come back. */
  left: Map<string, number>;
  play?: { match: Match; ticker: ReturnType<typeof setInterval> };
}

function cleanName(value: unknown): string {
  const name = typeof value === 'string' ? value.replace(/[\p{C}\s]+/gu, ' ').trim() : '';
  return [...name].slice(0, MAX_NAME_LENGTH).join('') || 'Driver';
}

/** All rooms on this server. They live in memory and disappear when empty. */
export class Rooms {
  private readonly rooms = new Map<string, Room>();
  private readonly seats = new Map<Client, { room: Room; player: PlayerInfo }>();

  get count(): number {
    return this.rooms.size;
  }

  /** Handles one parsed message. Anything malformed is ignored. */
  handle(client: Client, message: unknown): void {
    if (typeof message !== 'object' || message === null) return;
    const m = message as Record<string, unknown>;
    if (m.t === 'join') return this.join(client, m.name, m.code);

    const seat = this.seats.get(client);
    if (!seat) return;
    const { room, player } = seat;
    const isHost = room.hostId === player.id;
    if (m.t === 'state' && player.racing && isPackedSnapshot(m.s)) {
      this.sendToOthers(room, player, { t: 'state', id: player.id, s: m.s });
    } else if (m.t === 'item' && room.items && room.phase === 'racing' && player.racing && isItemEvent(m.e)) {
      this.sendToOthers(room, player, { t: 'item', id: player.id, e: m.e });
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
    } else if (m.t === 'team' && room.phase !== 'racing') {
      player.team = player.team ? 0 : 1;
      this.broadcastRoom(room);
    } else if (m.t === 'items' && isHost && room.phase !== 'racing' && typeof m.on === 'boolean') {
      room.items = m.on;
      this.broadcastRoom(room);
    } else if (m.t === 'start' && isHost && room.phase !== 'racing') this.start(room);
    else if (m.t === 'end' && isHost && room.phase === 'racing') this.endRace(room, 'lobby');
    else if (m.t === 'finish' && !room.play && room.phase === 'racing' && player.racing && player.finish === null) {
      if (typeof m.time !== 'number' || !(m.time > 0 && m.time < 7200)) return;
      player.finish = m.time;
      room.timer ??= setTimeout(() => this.endRace(room, 'results'), FINISH_WINDOW_MS);
      if (!this.endIfDone(room)) this.broadcastRoom(room);
    }
  }

  leave(client: Client): void {
    const seat = this.seats.get(client);
    if (!seat) return;
    const { room, player } = seat;
    this.seats.delete(client);
    room.clients.delete(player.id);
    room.players = room.players.filter((p) => p !== player);
    if (player.points > 0) room.left.set(player.name, player.points);
    if (room.players.length === 0) {
      this.stopTimers(room);
      this.rooms.delete(room.code);
      return;
    }
    if (room.hostId === player.id) room.hostId = room.players[0].id;
    if (!this.endIfDone(room)) this.broadcastRoom(room);
  }

  private join(client: Client, name: unknown, code: unknown): void {
    if (this.seats.has(client)) return;
    let room: Room | undefined;
    if (code === undefined) {
      if (this.rooms.size >= MAX_ROOMS) return client.send({ t: 'error', message: 'The server is full. Try again later.' });
      room = { code: this.newCode(), hostId: '', phase: 'lobby', laps: RACE_LAPS, trackId: TRACKS[0].id, match: null, cup: { rounds: DEFAULT_CUP_LENGTH, played: 0 }, left: new Map(), items: true, players: [], clients: new Map() };
      this.rooms.set(room.code, room);
    } else {
      room = this.rooms.get(String(code).trim().toUpperCase());
      if (!room) return client.send({ t: 'error', message: 'No room with that code. Check it with the host.' });
      if (room.players.length >= MAX_PLAYERS) return client.send({ t: 'error', message: 'That room is full.' });
    }
    const taken = new Set(room.players.map((p) => p.slot));
    let slot = 0;
    while (taken.has(slot)) slot++;
    const blue = room.players.filter((p) => p.team === 0).length;
    const team: Team = blue > room.players.length - blue ? 1 : 0;
    const cleaned = cleanName(name);
    const points = room.left.get(cleaned) ?? 0;
    room.left.delete(cleaned);
    const player: PlayerInfo = { id: randomUUID(), name: cleaned, points, gained: 0, slot, racing: false, finish: null, team, goals: 0 };
    room.hostId ||= player.id;
    room.players.push(player);
    room.clients.set(player.id, client);
    this.seats.set(client, { room, player });
    client.send({ t: 'joined', id: player.id });
    this.broadcastRoom(room);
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
    const points = roundPoints(room.players, play ? play.match.info.score : null);
    if (points.size === 0) return;
    cup.played++;
    for (const p of room.players) {
      p.gained = points.get(p.id) ?? 0;
      p.points += p.gained;
    }
  }

  private start(room: Room): void {
    if (room.cup.played >= room.cup.rounds) this.resetCup(room);
    room.phase = 'racing';
    for (const p of room.players) Object.assign(p, { racing: true, finish: null, goals: 0, gained: 0 });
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
    if (room.phase !== 'racing' || room.players.some((p) => p.racing && p.finish === null)) return false;
    this.endRace(room, 'results');
    return true;
  }

  private endRace(room: Room, phase: 'lobby' | 'results'): void {
    if (phase === 'results') this.award(room);
    this.stopTimers(room);
    room.phase = phase;
    if (phase === 'lobby') for (const p of room.players) Object.assign(p, { racing: false, finish: null });
    this.broadcastRoom(room);
  }

  private broadcastRoom({ clients: _clients, timer: _timer, play: _play, left: _left, ...info }: Room): void {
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
