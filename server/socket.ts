import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { SOCKET_PATH } from '../src/net/protocol';
import { Rooms, type Client } from './rooms';

const PING_MS = 15_000;
/** Cars send 20 updates a second; far more than that is not a normal player. */
const MAX_MESSAGES_PER_SECOND = 80;
/** Skip updates for connections that are this many bytes behind. */
const MAX_BACKLOG = 64 * 1024;

/** Adds the multiplayer socket to a web server. */
export function attachRooms(server: Pick<Server, 'on'>): Rooms {
  const rooms = new Rooms();
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  const alive = new WeakSet<WebSocket>();

  // Vite uses the same server for live reload, so only our own path is handled here.
  server.on('upgrade', (request: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (request.url?.split('?')[0] !== SOCKET_PATH) return;
    sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws, request));
  });

  sockets.on('connection', (ws: WebSocket) => {
    const client: Client = {
      send(message) {
        if (ws.readyState !== ws.OPEN) return;
        if ((message.t === 'state' || message.t === 'botStates') && ws.bufferedAmount > MAX_BACKLOG) return;
        ws.send(JSON.stringify(message));
      },
    };
    let windowStart = Date.now();
    let received = 0;
    alive.add(ws);
    ws.on('pong', () => alive.add(ws));
    ws.on('error', () => ws.terminate());
    ws.on('close', () => rooms.leave(client));
    ws.on('message', (data) => {
      const now = Date.now();
      if (now - windowStart > 1000) {
        windowStart = now;
        received = 0;
      }
      if (++received > MAX_MESSAGES_PER_SECOND) return ws.close(1008, 'Too many messages');
      try {
        rooms.handle(client, JSON.parse(String(data)));
      } catch {
        // Not JSON: ignore
      }
    });
  });

  // Drop players whose connection died without closing
  const timer = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!alive.has(ws)) ws.terminate();
      else {
        alive.delete(ws);
        ws.ping();
      }
    }
  }, PING_MS);
  timer.unref();
  return rooms;
}
