import { randomInt, randomUUID } from 'node:crypto';
import { MAX_NAME_LENGTH, MAX_PLAYERS, RACE_LAPS } from '../src/config/players';
import { findTrack, TRACKS } from '../src/config/track';
import { isItemEvent, isPackedSnapshot, type PlayerInfo, type RoomInfo, type ServerMessage } from '../src/net/protocol';

/** Letters that are easy to read out: no I, L or O. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 4;
const MAX_ROOMS = 500;
/** After the first car finishes, the rest have this long. */
export const FINISH_WINDOW_MS = 60_000;

export interface Client {
  send(message: ServerMessage): void;
}

interface Room extends RoomInfo {
  clients: Map<string, Client>;
  timer?: ReturnType<typeof setTimeout>;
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
    } else if (m.t === 'track' && isHost && room.phase !== 'racing' && findTrack(m.id)) {
      room.trackId = m.id as string;
      this.broadcastRoom(room);
    } else if (m.t === 'items' && isHost && room.phase !== 'racing' && typeof m.on === 'boolean') {
      room.items = m.on;
      this.broadcastRoom(room);
    } else if (m.t === 'start' && isHost && room.phase !== 'racing') this.start(room);
    else if (m.t === 'end' && isHost && room.phase === 'racing') this.endRace(room, 'lobby');
    else if (m.t === 'finish' && room.phase === 'racing' && player.racing && player.finish === null) {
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
    if (room.players.length === 0) {
      clearTimeout(room.timer);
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
      room = { code: this.newCode(), hostId: '', phase: 'lobby', laps: RACE_LAPS, trackId: TRACKS[0].id, items: true, players: [], clients: new Map() };
      this.rooms.set(room.code, room);
    } else {
      room = this.rooms.get(String(code).trim().toUpperCase());
      if (!room) return client.send({ t: 'error', message: 'No room with that code. Check it with the host.' });
      if (room.players.length >= MAX_PLAYERS) return client.send({ t: 'error', message: 'That room is full.' });
    }
    const taken = new Set(room.players.map((p) => p.slot));
    let slot = 0;
    while (taken.has(slot)) slot++;
    const player: PlayerInfo = { id: randomUUID(), name: cleanName(name), slot, racing: false, finish: null };
    room.hostId ||= player.id;
    room.players.push(player);
    room.clients.set(player.id, client);
    this.seats.set(client, { room, player });
    client.send({ t: 'joined', id: player.id });
    this.broadcastRoom(room);
  }

  private start(room: Room): void {
    room.phase = 'racing';
    for (const p of room.players) Object.assign(p, { racing: true, finish: null });
    this.broadcastRoom(room);
    this.broadcast(room, { t: 'start' });
  }

  private endIfDone(room: Room): boolean {
    if (room.phase !== 'racing' || room.players.some((p) => p.racing && p.finish === null)) return false;
    this.endRace(room, 'results');
    return true;
  }

  private endRace(room: Room, phase: 'lobby' | 'results'): void {
    clearTimeout(room.timer);
    room.timer = undefined;
    room.phase = phase;
    if (phase === 'lobby') for (const p of room.players) Object.assign(p, { racing: false, finish: null });
    this.broadcastRoom(room);
  }

  private broadcastRoom({ clients: _clients, timer: _timer, ...info }: Room): void {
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
