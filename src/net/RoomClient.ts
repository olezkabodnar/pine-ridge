import type { CarLook } from '../config/garage';
import type { ItemEvent } from '../items/ItemField';
import { SOCKET_PATH, type BallEvent, type ChatLine, type ClientMessage, type PlayerInfo, type RoomInfo, type ServerMessage } from './protocol';

export interface RoomEvents {
  onRoom(room: RoomInfo, me: PlayerInfo): void;
  onStart(room: RoomInfo, me: PlayerInfo): void;
  onState(id: string, packed: number[]): void;
  onItem(id: string, event: ItemEvent): void;
  onBall(id: string, event: BallEvent): void;
  onChat(lines: ChatLine[]): void;
  /** The room is gone: it could not be joined, or the connection dropped. */
  onEnd(reason: string): void;
}

/** Connection to one room. */
export class RoomClient {
  private readonly socket: WebSocket;
  private myId = '';
  private room: RoomInfo | null = null;
  private ended = false;

  constructor(name: string, code: string | undefined, look: CarLook, private readonly events: RoomEvents) {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    this.socket = new WebSocket(`${protocol}://${location.host}${SOCKET_PATH}`);
    this.socket.onopen = () => this.send({ t: 'join', name, code, look });
    this.socket.onmessage = (e) => this.receive(JSON.parse(e.data) as ServerMessage);
    this.socket.onclose = () => this.end(this.room ? 'Connection to the room was lost.' : 'Could not reach the game server.');
  }

  send(message: ClientMessage): void {
    if (this.socket.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  leave(): void {
    this.ended = true;
    this.socket.close();
  }

  private end(reason: string): void {
    if (this.ended) return;
    this.leave();
    this.events.onEnd(reason);
  }

  private receive(m: ServerMessage): void {
    if (this.ended) return;
    if (m.t === 'joined') this.myId = m.id;
    else if (m.t === 'error') this.end(m.message);
    else if (m.t === 'state') this.events.onState(m.id, m.s);
    else if (m.t === 'botStates') for (const [id, packed] of m.s) this.events.onState(id, packed);
    else if (m.t === 'item') this.events.onItem(m.id, m.e);
    else if (m.t === 'ball') this.events.onBall(m.id, m.e);
    else if (m.t === 'chat') this.events.onChat(m.lines);
    else {
      if (m.t === 'room') this.room = m.room;
      const me = this.room?.players.find((p) => p.id === this.myId);
      if (!this.room || !me) return;
      if (m.t === 'room') this.events.onRoom(this.room, me);
      else this.events.onStart(this.room, me);
    }
  }
}
