import { replayConfig as cfg } from '../config/arena';
import type { CarState } from '../physics/carPhysics';
import type { Ball } from './ball';

export interface ReplayFrame {
  /** In seconds. */
  time: number;
  ball: Ball;
  /** Cars as they were drawn, by player id. */
  cars: Record<string, CarState>;
}

/** Remembers the last few seconds of play. */
export class Replay {
  private frames: ReplayFrame[] = [];

  clear(): void {
    this.frames = [];
  }

  record(frame: ReplayFrame): void {
    this.frames.push(frame);
    // Keep some extra, because online the goal is confirmed a little later
    const oldest = frame.time - cfg.before - cfg.memory;
    if (this.frames[0].time < oldest - 1) this.frames = this.frames.filter((f) => f.time >= oldest);
  }

  /** The two frames around a moment, and how far it is between them. Null if nothing was recorded. */
  at(time: number): { from: ReplayFrame; to: ReplayFrame; blend: number } | null {
    const { frames } = this;
    if (frames.length === 0) return null;
    let next = frames.findIndex((f) => f.time > time);
    if (next < 0) next = frames.length;
    const from = frames[Math.max(0, next - 1)];
    const to = frames[Math.min(frames.length - 1, next)];
    const span = to.time - from.time;
    return { from, to, blend: span > 0 ? Math.min(1, Math.max(0, (time - from.time) / span)) : 0 };
  }
}
