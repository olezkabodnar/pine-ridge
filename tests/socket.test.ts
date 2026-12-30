import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { attachRooms } from '../server/socket';
import type { ServerMessage } from '../src/net/protocol';

it('connects two real sockets, relays a car, and notices a disconnect', async () => {
  const server = createServer();
  const rooms = attachRooms(server);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const url = `ws://127.0.0.1:${(server.address() as AddressInfo).port}/play`;

  const open = async () => {
    const ws = new WebSocket(url);
    const inbox: ServerMessage[] = [];
    ws.on('message', (d) => inbox.push(JSON.parse(String(d))));
    await new Promise((done) => ws.once('open', done));
    return { ws, inbox, send: (m: unknown) => ws.send(JSON.stringify(m)) };
  };
  const a = await open();
  a.send({ t: 'join', name: 'A' });
  await expect.poll(() => a.inbox.length).toBe(2);
  const room = a.inbox[1];
  if (room.t !== 'room') throw new Error('expected a room');

  const b = await open();
  b.ws.send('not json');
  b.send({ t: 'join', name: 'B', code: room.room.code });
  await expect.poll(() => b.inbox.length).toBe(2);
  a.send({ t: 'start' });
  const s = [1, 2, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0];
  a.send({ t: 'state', s });
  await expect.poll(() => b.inbox.at(-1)).toMatchObject({ t: 'state', s });

  b.ws.terminate();
  await expect.poll(() => { const m = a.inbox.at(-1); return m?.t === 'room' && m.room.players.length; }).toBe(1);
  a.ws.close();
  await expect.poll(() => rooms.count).toBe(0);
  server.close();
});
