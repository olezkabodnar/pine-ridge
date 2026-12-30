import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FINISH_WINDOW_MS, Rooms, type Client } from '../server/rooms';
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
  count(type: ServerMessage['t']) {
    return this.inbox.filter((m) => m.t === type).length;
  }
}

const state = [1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0];
let rooms: Rooms;
beforeEach(() => {
  vi.useFakeTimers();
  rooms = new Rooms();
});
afterEach(() => vi.useRealTimers());

function party(size: number) {
  const clients = Array.from({ length: size }, () => new FakeClient());
  rooms.handle(clients[0], { t: 'join', name: 'P0' });
  clients.slice(1).forEach((c, i) => rooms.handle(c, { t: 'join', name: `P${i + 1}`, code: clients[0].room.code }));
  return clients;
}

describe('rooms', () => {
  it('lets friends join by code, in any letter case', () => {
    const host = new FakeClient();
    const friend = new FakeClient();
    rooms.handle(host, { t: 'join', name: 'Host' });
    expect(host.room.code).toMatch(/^[A-Z]{4}$/);
    rooms.handle(friend, { t: 'join', name: '  Friend\n ', code: ` ${host.room.code.toLowerCase()}` });
    expect(host.room.players.map((p) => [p.name, p.slot])).toEqual([['Host', 0], ['Friend', 1]]);
  });

  it('explains wrong codes and full rooms', () => {
    const lost = new FakeClient();
    rooms.handle(lost, { t: 'join', name: 'x', code: 'NOPE' });
    expect(lost.inbox[0].t).toBe('error');
    const [host] = party(8);
    const ninth = new FakeClient();
    rooms.handle(ninth, { t: 'join', name: 'x', code: host.room.code });
    expect(ninth.inbox[0]).toEqual({ t: 'error', message: 'That room is full.' });
  });

  it('passes chat on to everyone, cleaned up, and shows it to friends who join later', () => {
    const [host, friend] = party(2);
    rooms.handle(friend, { t: 'chat', text: '  hi\n\u202Ethere \u{1F3CE} ' });
    rooms.handle(friend, { t: 'chat', text: ' \n ' });
    rooms.handle(friend, { t: 'chat', text: 7 });
    const line = { id: friend.room.players[1].id, name: 'P1', text: 'hi there \u{1F3CE}' };
    for (const c of [host, friend]) expect(c.inbox.filter((m) => m.t === 'chat')).toEqual([{ t: 'chat', lines: [line] }]);
    const late = new FakeClient();
    rooms.handle(late, { t: 'join', name: 'Late', code: host.room.code });
    expect(late.inbox.filter((m) => m.t === 'chat')).toEqual([{ t: 'chat', lines: [line] }]);
    expect(late.room).not.toHaveProperty('chat');
    rooms.handle(late, { t: 'chat', text: 'x'.repeat(500) });
    const last = host.inbox.at(-1);
    expect(last?.t === 'chat' && last.lines[0].text).toHaveLength(140);
  });

  it('drops chat that comes too fast, and keeps rooms apart', () => {
    const [host, friend] = party(2);
    const [stranger] = party(1);
    for (let i = 0; i < 9; i++) rooms.handle(friend, { t: 'chat', text: String(i) });
    expect(host.count('chat')).toBe(5);
    vi.advanceTimersByTime(5000);
    rooms.handle(friend, { t: 'chat', text: 'again' });
    expect(host.count('chat')).toBe(6);
    expect(stranger.count('chat')).toBe(0);
  });

  it('only lets the host start', () => {
    const [host, friend] = party(2);
    rooms.handle(friend, { t: 'start' });
    expect(host.room.phase).toBe('lobby');
    rooms.handle(host, { t: 'start' });
    expect(friend.room.phase).toBe('racing');
    expect(friend.count('start')).toBe(1);
  });

  it('sends car updates to the others only, and drops bad ones', () => {
    const [host, friend] = party(2);
    rooms.handle(host, { t: 'start' });
    rooms.handle(host, { t: 'state', s: state });
    rooms.handle(host, { t: 'state', s: [NaN] });
    rooms.handle(host, { t: 'state', s: 'x' });
    expect(friend.count('state')).toBe(1);
    expect(host.count('state')).toBe(0);
  });

  it('shares items during a race, unless the host turned them off', () => {
    const [host, friend] = party(2);
    const box = { t: 'item', e: { k: 'box', i: 1 } };
    rooms.handle(host, box);
    rooms.handle(friend, { t: 'items', on: false });
    expect(host.room.items).toBe(true);
    rooms.handle(host, { t: 'start' });
    rooms.handle(host, box);
    rooms.handle(host, { t: 'item', e: { k: 'junk' } });
    expect(friend.count('item')).toBe(1);
    rooms.handle(host, { t: 'end' });
    rooms.handle(host, { t: 'items', on: false });
    rooms.handle(host, { t: 'start' });
    rooms.handle(host, box);
    expect(friend.room.items).toBe(false);
    expect(friend.count('item')).toBe(1);
  });

  it('lets only the host pick the map, and not during a race', () => {
    const [host, friend] = party(2);
    rooms.handle(friend, { t: 'track', id: 'frostpeak' });
    rooms.handle(host, { t: 'track', id: 'nowhere' });
    expect(host.room.trackId).toBe('pine-ridge');
    rooms.handle(host, { t: 'track', id: 'neon-harbor' });
    expect(friend.room.trackId).toBe('neon-harbor');
    rooms.handle(host, { t: 'start' });
    rooms.handle(host, { t: 'track', id: 'frostpeak' });
    expect(host.room.trackId).toBe('neon-harbor');
  });

  it('shows results when everyone is done, and can race again', () => {
    const [host, friend] = party(2);
    rooms.handle(host, { t: 'start' });
    rooms.handle(host, { t: 'finish', time: 150.5 });
    rooms.handle(host, { t: 'finish', time: 1 });
    expect(friend.room.phase).toBe('racing');
    rooms.handle(friend, { t: 'finish', time: 155 });
    expect(host.room.phase).toBe('results');
    expect(host.room.players.map((p) => p.finish)).toEqual([150.5, 155]);
    rooms.handle(host, { t: 'start' });
    expect(host.room.players.map((p) => p.finish)).toEqual([null, null]);
  });

  it('does not wait forever for the last car', () => {
    const [host] = party(2);
    rooms.handle(host, { t: 'start' });
    rooms.handle(host, { t: 'finish', time: 150 });
    vi.advanceTimersByTime(FINISH_WINDOW_MS + 1);
    expect(host.room.phase).toBe('results');
  });

  it('makes late joiners wait for the next race', () => {
    const [host] = party(1);
    rooms.handle(host, { t: 'start' });
    const late = new FakeClient();
    rooms.handle(late, { t: 'join', name: 'Late', code: host.room.code });
    expect(late.room.players[1].racing).toBe(false);
    rooms.handle(host, { t: 'finish', time: 150 });
    expect(late.room.phase).toBe('results');
  });

  it('passes the host role on, frees the seat, and deletes empty rooms', () => {
    const [host, friend] = party(2);
    rooms.leave(host);
    expect(friend.room.hostId).toBe(friend.room.players[0].id);
    const next = new FakeClient();
    rooms.handle(next, { t: 'join', name: 'Next', code: friend.room.code });
    expect(next.room.players.at(-1)!.slot).toBe(0);
    rooms.leave(friend);
    rooms.leave(next);
    expect(rooms.count).toBe(0);
  });

  it('ends the race if the only unfinished player leaves', () => {
    const [host, friend] = party(2);
    rooms.handle(host, { t: 'start' });
    rooms.handle(host, { t: 'finish', time: 150 });
    rooms.leave(friend);
    expect(host.room.phase).toBe('results');
  });

  it('survives junk', () => {
    const client = new FakeClient();
    for (const junk of [null, 5, 'x', [], {}, { t: 'start' }, { t: 'finish' }, { t: 'state' }]) rooms.handle(client, junk);
    rooms.leave(client);
    expect(client.inbox).toEqual([]);
  });
});
