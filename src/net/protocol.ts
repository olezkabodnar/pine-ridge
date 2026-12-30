import type { MatchInfo } from '../arena/Match';
import { MAX_BOTS, type BotLevel } from '../config/bots';
import type { CarLook } from '../config/garage';
import type { Team } from '../config/arena';
import type { CarState, Controls } from '../physics/carPhysics';
import type { ItemEvent } from '../items/ItemField';
import type { Damage } from '../physics/damage';

/** Messages shared by the game and the server. */

export interface PlayerInfo {
  id: string;
  name: string;
  /** Bots are driven by the host's game. */
  bot: boolean;
  /** Seat in the room: decides colour and grid position. */
  slot: number;
  look: CarLook;
  /** False for someone who joined during a race and is waiting for the next one. */
  racing: boolean;
  /** Total race time in seconds, once finished. */
  finish: number | null;
  /** Drift points of the whole run, once finished or out of time. Null in other modes. */
  score: number | null;
  /** Used in the arena only. */
  team: Team;
  goals: number;
  /** Championship points in total, and from the last round. */
  points: number;
  gained: number;
}

export interface RoomInfo {
  code: string;
  hostId: string;
  phase: 'lobby' | 'racing' | 'results';
  laps: number;
  /** A track, or `ARENA_ID` for the ball game. */
  trackId: string;
  /** The current or last ball game. */
  match: MatchInfo | null;
  /** The championship: how many rounds it has, 0 if it is off, and how many are done. */
  cup: { rounds: number; played: number };
  /** Bots the host asked for. There are fewer while real players need the seats. */
  bots: { count: number; level: BotLevel };
  /** Points for drifting decide, not the time. There are no item boxes then. */
  drift: boolean;
  /** Whether item boxes are on. */
  items: boolean;
  players: PlayerInfo[];
}

export interface ChatLine {
  /** The player, who may have left since. */
  id: string;
  name: string;
  text: string;
}

/** Player id and packed snapshot of each bot. */
export type BotStates = [id: string, packed: number[]][];

export type BallEvent =
  /** Position and velocity of the ball. The player with the highest `seq`, who touched it last, is right.
   *  `by` names the bot that touched it, if it was one of the sender's bots. */
  | { k: 'ball'; round: number; seq: number; s: number[]; by?: string }
  /** A nitro pad was used. */
  | { k: 'pad'; round: number; i: number };

export type ClientMessage =
  | { t: 'join'; name: string; code?: string; look?: CarLook }
  /** Changes how this player's car looks. Not during a race. */
  | { t: 'look'; look: CarLook }
  | { t: 'start' }
  /** The host ends the race early. */
  | { t: 'end' }
  /** The host picks the map. */
  | { t: 'track'; id: string }
  /** The host turns item boxes on or off. */
  | { t: 'items'; on: boolean }
  /** The host picks between a drift contest and a race. */
  | { t: 'drift'; on: boolean }
  /** `score` is for drift contests. The host sets `bot` to speak for one of the bots. */
  | { t: 'finish'; time: number; score?: number; bot?: string }
  | { t: 'item'; e: ItemEvent; bot?: string }
  | { t: 'bots'; count: number; level: BotLevel }
  /** Where the bots are. Only from the host. */
  | { t: 'botStates'; s: BotStates }
  /** The host sets the length of the championship. */
  | { t: 'cup'; rounds: number }
  /** Moves this player to the other team. */
  | { t: 'team' }
  /** `by` is the last player of the scoring team who touched the ball. */
  | { t: 'goal'; round: number; team: Team; by: string | null }
  | { t: 'ball'; e: BallEvent }
  | { t: 'chat'; text: string }
  | { t: 'state'; s: number[] };

export type ServerMessage =
  | { t: 'joined'; id: string }
  | { t: 'room'; room: RoomInfo }
  | { t: 'start' }
  | { t: 'state'; id: string; s: number[] }
  | { t: 'botStates'; s: BotStates }
  | { t: 'item'; id: string; e: ItemEvent }
  | { t: 'ball'; id: string; e: BallEvent }
  /** New messages, or the last ones for somebody who joined. */
  | { t: 'chat'; lines: ChatLine[] }
  | { t: 'error'; message: string };

export const SOCKET_PATH = '/play';

/** What other players need to draw a car. */
export interface Snapshot {
  /** Sender's clock in milliseconds. */
  time: number;
  car: Pick<CarState, 'x' | 'z' | 'heading' | 'vx' | 'vz' | 'yawRate' | 'steer' | 'nitroActive' | 'stun' | 'shield' | 'emp' | 'ghost' | 'y' | 'vy' | 'upX' | 'upY' | 'upZ' | 'air' | 'flip'>;
  controls: Pick<Controls, 'handbrake'> & { braking: boolean };
  offRoad: boolean;
  damage: Damage;
  /** Metres driven since the start line. */
  progress: number;
  /** Drift points so far. */
  score?: number;
}

const LENGTH = 19;
/** Place of the drift points in a packed snapshot. */
const SCORE = LENGTH - 1;
export const MAX_SCORE = 10_000_000;
export const isScore = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_SCORE;
/** Drift points in a packed snapshot, or 0 if they make no sense. */
export const scoreOf = (packed: number[]) => (isScore(packed[SCORE]) ? packed[SCORE] : 0);

const round = (v: number, digits: number) => Number(v.toFixed(digits));

/** Snapshots are sent many times a second, so they travel as a short list of numbers. */
export function packSnapshot({ time, car, controls, offRoad, damage, progress, score = 0 }: Snapshot): number[] {
  const flags = (car.nitroActive ? 1 : 0) | (controls.braking ? 2 : 0) | (controls.handbrake ? 4 : 0) | (offRoad ? 8 : 0) | (car.shield > 0 ? 16 : 0) | (car.stun > 0 ? 32 : 0) | (car.emp > 0 ? 64 : 0) | (car.ghost > 0 ? 128 : 0) | (car.flip > 0 ? 256 : 0) | (car.air ? 512 : 0);
  return [
    Math.round(time), round(car.x, 2), round(car.z, 2), round(car.heading, 3), round(car.vx, 2), round(car.vz, 2),
    round(car.yawRate, 3), round(car.steer, 2), flags,
    round(damage.front, 2), round(damage.rear, 2), round(damage.left, 2), round(damage.right, 2), round(progress, 1), round(car.y, 2), round(car.vy, 2), round(car.upX, 3), round(car.upZ, 3), score,
  ];
}

export function isPackedSnapshot(s: unknown): s is number[] {
  return Array.isArray(s) && s.length === LENGTH && s.every((v) => typeof v === 'number' && Number.isFinite(v));
}

export function isBotStates(s: unknown): s is BotStates {
  return Array.isArray(s) && s.length <= MAX_BOTS && s.every((b) => Array.isArray(b) && b.length === 2 && typeof b[0] === 'string' && isPackedSnapshot(b[1]));
}

const isId = (v: unknown) => typeof v === 'string' && /^[\w-]{1,40}$/.test(v);

export function isItemEvent(value: unknown): value is ItemEvent {
  if (typeof value !== 'object' || value === null) return false;
  const e = value as Record<string, unknown>;
  if (e.k === 'box') return Number.isInteger(e.i) && (e.i as number) >= 0 && (e.i as number) < 100 && (e.blast === undefined || e.blast === true);
  if (!isId(e.id)) return false;
  if (e.k === 'oil' || e.k === 'mine' || e.k === 'emp') return Number.isFinite(e.x) && Number.isFinite(e.z);
  if (e.k === 'rocket') return (e.target === '' || isId(e.target)) && Number.isFinite(e.from) && Number.isFinite(e.side);
  return e.k === 'gone' && typeof e.hit === 'boolean';
}

const isCount = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;

export function isBallEvent(value: unknown): value is BallEvent {
  if (typeof value !== 'object' || value === null) return false;
  const e = value as Record<string, unknown>;
  if (!isCount(e.round)) return false;
  if (e.k === 'pad') return isCount(e.i) && (e.i as number) < 100;
  return e.k === 'ball' && isCount(e.seq) && (e.by === undefined || isId(e.by)) && Array.isArray(e.s) && e.s.length === 6 && e.s.every((v) => typeof v === 'number' && Number.isFinite(v));
}

export function unpackSnapshot(s: number[]): Snapshot {
  const [time, x, z, heading, vx, vz, yawRate, steer, flags, front, rear, left, right, progress, y, vy, upX, upZ, score] = s;
  return {
    time,
    car: { x, z, heading, vx, vz, yawRate, steer, nitroActive: (flags & 1) > 0, shield: flags & 16 ? 1 : 0, stun: flags & 32 ? 1 : 0, emp: flags & 64 ? 1 : 0, ghost: flags & 128 ? 1 : 0, y, vy, upX, upY: Math.sqrt(Math.max(0, 1 - upX * upX - upZ * upZ)), upZ, air: (flags & 512) > 0, flip: flags & 256 ? 1 : 0 },
    controls: { braking: (flags & 2) > 0, handbrake: (flags & 4) > 0 },
    offRoad: (flags & 8) > 0,
    damage: { front, rear, left, right },
    progress,
    score,
  };
}
