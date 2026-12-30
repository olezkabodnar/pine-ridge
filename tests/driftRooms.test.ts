import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DRIFT_WINDOW_MS, FINISH_WINDOW_MS, Rooms, type Client } from '../server/rooms';
import { ARENA_ID } from '../src/config/arena';
import type { RoomInfo, ServerMessage } from '../src/net/protocol';

class Player implements Client {
  room!: RoomInfo;
  items = 0;
  send(m: ServerMessage) {
    if (m.t === 'room') this.room = structuredClone(m.room);
    if (m.t === 'item') this.items++;
  }
}

const state = (score: number) => [1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, score];
let rooms: Rooms;
let clients: Player[];
const say = (i: number, message: object) => rooms.handle(clients[i], message);
const get = <K extends 'score' | 'points' | 'finish'>(key: K) => clients[0].room.players.map((p) => p[key]);

beforeEach(() => {
  vi.useFakeTimers();
  rooms = new Rooms();
  clients = [new Player(), new Player(), new Player()];
  say(0, { t: 'join', name: 'A' });
  for (const i of [1, 2]) say(i, { t: 'join', name: 'ABC'[i], code: clients[0].room.code });
  say(0, { t: 'drift', on: true });
});
afterEach(() => vi.useRealTimers());

describe('drift contest in a room', () => {
  it('is chosen by the host, and not during a race', () => {
    say(1, { t: 'drift', on: false });
    say(0, { t: 'drift', on: 'no' });
    expect(clients[2].room.drift).toBe(true);
    say(0, { t: 'start' });
    say(0, { t: 'drift', on: false });
    expect(clients[2].room.drift).toBe(true);
  });

  it('is won by points, not by time', () => {
    say(0, { t: 'start' });
    say(0, { t: 'finish', time: 60, score: 100 });
    say(1, { t: 'finish', time: 90, score: 900 });
    say(2, { t: 'finish', time: 80, score: 500 });
    expect(clients[0].room.phase).toBe('results');
    expect(get('score')).toEqual([100, 900, 500]);
    expect(get('points')).toEqual([6, 10, 8]);
  });

  it('needs a sensible score', () => {
    say(0, { t: 'start' });
    for (const score of [undefined, -1, 1.5, '9', NaN, 1e12]) say(0, { t: 'finish', time: 60, score });
    expect(get('finish')).toEqual([null, null, null]);
  });

  it('gives slow drivers longer, and then counts the points they have', () => {
    say(0, { t: 'start' });
    say(1, { t: 'state', s: state(700) });
    say(0, { t: 'finish', time: 60, score: 300 });
    vi.advanceTimersByTime(FINISH_WINDOW_MS + 1);
    expect(clients[0].room.phase).toBe('racing');
    vi.advanceTimersByTime(DRIFT_WINDOW_MS - FINISH_WINDOW_MS);
    expect(clients[0].room.phase).toBe('results');
    expect(get('score')).toEqual([300, 700, 0]);
    expect(get('points')).toEqual([8, 10, 0]);
  });

  it('starts every contest without old points, and has no items', () => {
    say(0, { t: 'start' });
    say(1, { t: 'state', s: state(700) });
    say(0, { t: 'item', e: { k: 'box', i: 1 } });
    expect(clients[1].items).toBe(0);
    say(0, { t: 'end' });
    say(0, { t: 'start' });
    expect(get('score')).toEqual([null, null, null]);
    say(0, { t: 'finish', time: 60, score: 300 });
    vi.advanceTimersByTime(DRIFT_WINDOW_MS + 1);
    expect(get('score')).toEqual([300, 0, 0]);
  });

  it('counts bots too', () => {
    say(0, { t: 'bots', count: 1, level: 'easy' });
    say(0, { t: 'start' });
    const bot = clients[0].room.players.find((p) => p.bot)!.id;
    say(0, { t: 'botStates', s: [[bot, state(50)]] });
    for (const i of [0, 1, 2]) say(i, { t: 'finish', time: 60, score: i });
    say(0, { t: 'finish', time: 70, score: 80, bot });
    expect(get('score')).toEqual([0, 1, 2, 80]);
    expect(get('points')).toEqual([5, 6, 8, 10]);
  });

  it('does not change Car Soccer or normal races', () => {
    say(0, { t: 'track', id: ARENA_ID });
    say(0, { t: 'start' });
    expect(clients[0].room.drift).toBe(false);
    say(0, { t: 'end' });
    say(0, { t: 'track', id: 'pine-ridge' });
    say(0, { t: 'start' });
    say(0, { t: 'finish', time: 60, score: 5 });
    expect(get('score')).toEqual([null, null, null]);
  });
});
