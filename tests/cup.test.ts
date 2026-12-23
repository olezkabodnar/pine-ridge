import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FINISH_WINDOW_MS, Rooms, type Client } from '../server/rooms';
import { ARENA_ID } from '../src/config/arena';
import type { RoomInfo, ServerMessage } from '../src/net/protocol';
import { leaders } from '../src/race/cup';

class Player implements Client {
  room!: RoomInfo;
  send(m: ServerMessage) {
    if (m.t === 'room') this.room = structuredClone(m.room);
  }
}

let rooms: Rooms;
let clients: Player[];
const say = (i: number, message: object) => rooms.handle(clients[i], message);
const points = () => clients[0].room.players.map((p) => p.points);
/** Everyone finishes, in this order. */
const race = (...order: number[]) => {
  say(0, { t: 'start' });
  order.forEach((i, place) => say(i, { t: 'finish', time: 60 + place }));
  vi.advanceTimersByTime(FINISH_WINDOW_MS + 1);
};

beforeEach(() => {
  vi.useFakeTimers();
  rooms = new Rooms();
  clients = [new Player(), new Player(), new Player()];
  say(0, { t: 'join', name: 'A' });
  for (const i of [1, 2]) say(i, { t: 'join', name: 'ABC'[i], code: clients[0].room.code });
});
afterEach(() => vi.useRealTimers());

describe('championship', () => {
  it('adds up points by finishing place, with none for cars that did not finish', () => {
    race(1, 0, 2);
    expect(points()).toEqual([8, 10, 6]);
    race(2, 1);
    expect(points()).toEqual([8, 18, 16]);
    expect(clients[2].room.players.map((p) => p.gained)).toEqual([0, 8, 10]);
    expect(clients[0].room.cup).toEqual({ rounds: 5, played: 2 });
  });

  it('gives points for winning matches and for goals', () => {
    say(0, { t: 'track', id: ARENA_ID });
    say(0, { t: 'start' });
    vi.advanceTimersByTime(4000);
    const [a] = clients[0].room.players;
    expect(clients[0].room.players.map((p) => p.team)).toEqual([0, 1, 0]);
    say(0, { t: 'goal', round: 1, team: 0, by: a.id });
    vi.advanceTimersByTime(250_000);
    expect(clients[0].room.phase).toBe('results');
    expect(points()).toEqual([9, 3, 8]);
  });

  it('does not count a round that the host ends early', () => {
    say(0, { t: 'start' });
    say(1, { t: 'finish', time: 60 });
    say(0, { t: 'end' });
    expect(clients[0].room.cup.played).toBe(0);
    expect(points()).toEqual([0, 0, 0]);
  });

  it('keeps the result after the last round, then starts again from zero', () => {
    say(1, { t: 'cup', rounds: 3 });
    expect(clients[0].room.cup.rounds).toBe(5);
    say(0, { t: 'cup', rounds: 4 });
    expect(clients[0].room.cup.rounds).toBe(5);
    say(0, { t: 'cup', rounds: 3 });
    for (let i = 0; i < 3; i++) race(0, 1, 2);
    expect(points()).toEqual([30, 24, 18]);
    expect(clients[0].room.cup).toEqual({ rounds: 3, played: 3 });
    say(0, { t: 'start' });
    expect(points()).toEqual([0, 0, 0]);
    expect(clients[0].room.cup.played).toBe(0);
  });

  it('can be turned off', () => {
    race(0, 1, 2);
    say(0, { t: 'cup', rounds: 0 });
    expect(points()).toEqual([0, 0, 0]);
    race(0, 1, 2);
    expect(points()).toEqual([0, 0, 0]);
  });

  it('gives points back to a player who returns', () => {
    race(1, 0, 2);
    const { code } = clients[0].room;
    rooms.leave(clients[1]);
    clients[1] = new Player();
    say(1, { t: 'join', name: 'B', code });
    expect(clients[1].room.players.find((p) => p.name === 'B')!.points).toBe(10);
  });

  it('can be shared after a tie', () => {
    expect(leaders([{ points: 5 }, { points: 5 }, { points: 1 }])).toHaveLength(2);
    expect(leaders([{ points: 0 }])).toEqual([]);
  });
});
