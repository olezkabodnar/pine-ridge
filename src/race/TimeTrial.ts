import { mod } from '../core/math';

export interface LapRecord {
  time: number;
  /** Time from the start of the lap to the end of each sector. */
  splits: number[];
}

export type RaceEvent =
  | { type: 'count'; value: number }
  | { type: 'go' }
  | { type: 'split'; sector: number; time: number; delta: number | null }
  | { type: 'lap'; lap: number; time: number; delta: number | null; isBest: boolean };

/** Seconds before the start. */
export const COUNTDOWN = 3;

/** Countdown, lap and sector timing. Works only from distance along the track. */
export class TimeTrial {
  countdown = COUNTDOWN;
  lap = 1;
  lapTime = 0;
  lastLap: number | null = null;

  /** Distance driven since the start line. Goes down when driving backwards. */
  progress: number;
  private splits: number[] = [];

  constructor(
    private readonly trackLength: number,
    private readonly sectors: number,
    startDistance: number,
    public best: LapRecord | null,
  ) {
    this.progress = startDistance > trackLength / 2 ? startDistance - trackLength : startDistance;
  }

  get running(): boolean {
    return this.countdown <= 0;
  }

  update(dt: number, distance: number): RaceEvent[] {
    if (!this.running) {
      const before = Math.ceil(this.countdown);
      const first = this.countdown === COUNTDOWN;
      this.countdown -= dt;
      if (this.running) return [{ type: 'go' }];
      const now = Math.ceil(this.countdown);
      return first || now !== before ? [{ type: 'count', value: now }] : [];
    }

    const previous = this.progress;
    const half = this.trackLength / 2;
    this.progress += mod(distance - previous + half, this.trackLength) - half;
    this.lapTime += dt;

    const sector = this.splits.length;
    const gate = this.trackLength * (this.lap - 1 + (sector + 1) / this.sectors);
    if (this.progress < gate) return [];

    // The line was crossed part-way through this step; work out exactly when.
    const overshoot = dt * ((this.progress - gate) / (this.progress - previous));
    const time = this.lapTime - overshoot;
    this.splits.push(time);
    const reference = this.best?.splits[sector];
    const delta = reference === undefined ? null : time - reference;
    if (sector + 1 < this.sectors) return [{ type: 'split', sector, time, delta }];

    const isBest = !this.best || time < this.best.time;
    if (isBest) this.best = { time, splits: this.splits };
    const event: RaceEvent = { type: 'lap', lap: this.lap, time, delta, isBest };
    this.lastLap = time;
    this.lap++;
    this.lapTime = overshoot;
    this.splits = [];
    return [event];
  }
}
