import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Rooms, type Client } from '../server/rooms';
import type { RoomInfo, ServerMessage } from '../src/net/protocol';

class FakeClient implements Client {
  readonly inbox: ServerMessage[] = [];
  send(message: ServerMessage) {
    this.inbox.push(structuredClone(message));
  }
  get room(): RoomInfo {
    const last = this.inbox.filter((m) => m.t === 'room').at(-1);
    if (last?.t !== 'room') throw new Error('not in a room');
    return last.room;
  }
  get bots() {
    return this.room.players.filter((p) => p.bot);
  }
}

const state = [1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0];
let rooms: Rooms;
beforeEach(() => {
  vi.useFakeTimers();
  rooms = new Rooms();
});
afterEach(() => vi.useRealTimers());

function join(host: FakeClient, name: string) {
  const client = new FakeClient();
  rooms.handle(client, { t: 'join', name, code: host.room.code });
  return client;
}

function party(size: number, bots: number) {
  const host = new FakeClient();
  rooms.handle(host, { t: 'join', name: 'P0' });
  const friends = Array.from({ length: size - 1 }, (_, i) => join(host, `P${i + 1}`));
  rooms.handle(host, { t: 'bots', count: bots, level: 'hard' });
  return [host, ...friends];
}

describe('bots in a room', () => {
  it('are off until the host asks for them, and can be turned off again', () => {
    const [host, friend] = party(2, 0);
    expect(host.bots).toHaveLength(0);
    rooms.handle(friend, { t: 'bots', count: 3, level: 'easy' });
    expect(host.bots).toHaveLength(0);
    rooms.handle(host, { t: 'bots', count: 3, level: 'easy' });
    expect(friend.bots).toHaveLength(3);
    expect(friend.room.bots).toEqual({ count: 3, level: 'easy' });
    expect(new Set(friend.room.players.map((p) => p.slot)).size).toBe(5);
    rooms.handle(host, { t: 'bots', count: 0, level: 'easy' });
    expect(friend.bots).toHaveLength(0);
  });

  it('ignores impossible settings', () => {
    const [host] = party(1, 2);
    for (const [count, level] of [[8, 'easy'], [-1, 'easy'], [1.5, 'easy'], ['3', 'easy'], [3, 'brutal']]) {
      rooms.handle(host, { t: 'bots', count, level } as never);
    }
    expect(host.room.bots).toEqual({ count: 2, level: 'hard' });
  });

  it('give their seat to real players and come back when there is room', () => {
    const [host] = party(1, 7);
    expect(host.room.players).toHaveLength(8);
    const friend = join(host, 'Friend');
    expect(host.room.players).toHaveLength(8);
    expect(host.bots).toHaveLength(6);
    rooms.leave(friend);
    expect(host.bots).toHaveLength(7);
  });

  it('balance the teams', () => {
    const [host] = party(1, 5);
    const reds = () => host.room.players.filter((p) => p.team === 1).length;
    expect(reds()).toBe(3);
    rooms.handle(host, { t: 'team' });
    expect(reds()).toBe(3);
  });

  it('are driven by the host only', () => {
    const [host, friend] = party(2, 1);
    rooms.handle(host, { t: 'start' });
    const bot = host.bots[0].id;
    const human = host.room.players[1].id;
    rooms.handle(friend, { t: 'botStates', s: [[bot, state]] });
    rooms.handle(friend, { t: 'finish', time: 5, bot });
    rooms.handle(host, { t: 'finish', time: 5, bot: human });
    expect(host.inbox.some((m) => m.t === 'botStates')).toBe(false);
    expect(host.room.players.every((p) => p.finish === null)).toBe(true);

    rooms.handle(host, { t: 'botStates', s: [[bot, state], [human, state]] });
    expect(friend.inbox.at(-1)).toEqual({ t: 'botStates', s: [[bot, state]] });
    rooms.handle(host, { t: 'item', e: { k: 'box', i: 1 }, bot });
    expect(friend.inbox.at(-1)).toMatchObject({ t: 'item', id: bot });
    rooms.handle(host, { t: 'finish', time: 60, bot });
    expect(friend.bots[0].finish).toBe(60);
  });

  it('take part in the championship', () => {
    const [host] = party(1, 2);
    rooms.handle(host, { t: 'cup', rounds: 3 });
    rooms.handle(host, { t: 'start' });
    host.bots.forEach((b, i) => rooms.handle(host, { t: 'finish', time: 60 + i, bot: b.id }));
    rooms.handle(host, { t: 'finish', time: 70 });
    expect(host.room.phase).toBe('results');
    expect(host.bots[0].points).toBeGreaterThan(host.bots[1].points);
    expect(host.bots[1].points).toBeGreaterThan(host.room.players[0].points);
  });

  it('pass to a racing player when the host leaves, never to a bot or a spectator', () => {
    const [host, racer] = party(2, 3);
    rooms.handle(host, { t: 'start' });
    const late = join(host, 'Late');
    rooms.leave(host);
    expect(racer.room.hostId).toBe(racer.room.players.find((p) => p.name === 'P1')!.id);
    expect(racer.bots).toHaveLength(3);
    // With nobody left in the race, it ends
    rooms.leave(racer);
    expect(late.room.phase).toBe('results');
    expect(late.room.players.find((p) => p.id === late.room.hostId)!.bot).toBe(false);
  });

  it('do not keep an empty room open', () => {
    const [host] = party(1, 3);
    const { code } = host.room;
    rooms.leave(host);
    const lost = new FakeClient();
    rooms.handle(lost, { t: 'join', name: 'x', code });
    expect(lost.inbox[0].t).toBe('error');
  });
});
