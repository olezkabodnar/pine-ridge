import { driftScoring as cfg } from '../config/drift';
import { localVelocity, type CarState } from '../physics/carPhysics';

export type DriftEvent = { type: 'banked' | 'lost'; points: number };

/**
 * Points for sliding. Drifts close together form a chain, which is worth more the longer it gets.
 * Only new road counts, so circling on the spot gives nothing.
 */
export class DriftScore {
  /** Points banked in this lap. */
  lapScore = 0;
  lastLap: number | null = null;
  private finishedLaps: number;
  /** Points of the current chain, before the multiplier. */
  private base = 0;
  /** Seconds left to start the next drift of the chain. */
  private graceLeft = 0;
  /** Furthest place reached, as distance from the start line. */
  private furthest: number;

  /** `banked` are points from before, when another player's game takes over a bot. */
  constructor(progress: number, public best: number | null, banked = 0) {
    this.finishedLaps = banked;
    this.furthest = progress;
  }

  /** Points banked since the start. */
  get total(): number {
    return this.finishedLaps + this.lapScore;
  }

  get multiplier(): number {
    return Math.min(cfg.maxMultiplier, 1 + Math.floor(this.base / cfg.multiplierStep));
  }

  /** What the current chain is worth. */
  get chain(): number {
    return Math.round(this.base * this.multiplier);
  }

  /** How much time is left to go on with the chain, from 0 to 1. */
  get hold(): number {
    return this.graceLeft / cfg.grace;
  }

  /** `canSlide` is false where a slide cannot count: off the road, in the air or on a loop. */
  step(dt: number, car: CarState, progress: number, canSlide: boolean, impact: number): DriftEvent | null {
    const gained = Math.max(0, progress - this.furthest);
    this.furthest = Math.max(this.furthest, progress);
    if (impact > cfg.crash || car.stun > 0) return this.end('lost');

    const { forward, right } = localVelocity(car);
    const angle = Math.atan2(Math.abs(right), forward);
    if (canSlide && forward > 0 && angle > cfg.minAngle && Math.hypot(forward, right) > cfg.minSpeed) {
      // Sliding over old road neither adds points nor keeps the chain alive
      if (gained > 0) {
        this.base += gained * cfg.perMetre * Math.min(1, angle / cfg.fullAngle);
        this.graceLeft = cfg.grace;
        return null;
      }
    }
    this.graceLeft = Math.max(0, this.graceLeft - dt);
    return this.graceLeft === 0 ? this.end('banked') : null;
  }

  /** Loses the chain, for example after falling into the water. */
  drop(): DriftEvent | null {
    return this.end('lost');
  }

  /** Banks the chain and closes the lap. */
  finishLap(): { score: number; isBest: boolean } {
    this.end('banked');
    const score = this.lapScore;
    const isBest = score > (this.best ?? 0);
    if (isBest) this.best = score;
    this.lastLap = score;
    this.finishedLaps += score;
    this.lapScore = 0;
    return { score, isBest };
  }

  private end(type: DriftEvent['type']): DriftEvent | null {
    const points = this.chain;
    this.base = this.graceLeft = 0;
    if (points === 0) return null;
    if (type === 'banked') this.lapScore += points;
    return { type, points };
  }
}
