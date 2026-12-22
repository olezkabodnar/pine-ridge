import { clamp } from '../core/math';
import type { CarState } from '../physics/carPhysics';
import type { Snapshot } from './protocol';

/** Longest time, in seconds, that movement is guessed when no update arrives. */
const MAX_PREDICTION = 0.4;
/** How fast a wrong guess is blended out. */
const CORRECTION_RATE = 7;
/** Errors larger than this, in metres, jump instead of blending. */
const JUMP_DISTANCE = 15;

/** Another player's car: predicts where it is now from its last update. Times are in milliseconds. */
export class RemoteCar {
  latest: Snapshot | null = null;
  private receivedAt = 0;
  /** Smallest seen difference between our clock and the sender's. */
  private clockOffset = Infinity;
  private error = { x: 0, z: 0, heading: 0 };
  private errorAt = 0;

  constructor(private readonly initial: CarState) {}

  push(snapshot: Snapshot, now: number): void {
    if (this.latest && snapshot.time <= this.latest.time) return;
    const shown = this.latest ? this.sample(now) : null;
    this.latest = snapshot;
    this.receivedAt = now;
    // Drifts up slowly, in case the connection gets slower
    this.clockOffset = Math.min(this.clockOffset + 0.2, now - snapshot.time);

    this.error = { x: 0, z: 0, heading: 0 };
    this.errorAt = now;
    if (!shown) return;
    const actual = this.sample(now);
    const error = { x: shown.x - actual.x, z: shown.z - actual.z, heading: shown.heading - actual.heading };
    if (Math.hypot(error.x, error.z) < JUMP_DISTANCE) this.error = error;
  }

  /** True when no update has come for a while. */
  isStale(now: number): boolean {
    return now - this.receivedAt > 1500;
  }

  sample(now: number): CarState {
    if (!this.latest) return this.initial;
    const { car, time } = this.latest;
    const age = clamp((now - time - this.clockOffset) / 1000, 0, MAX_PREDICTION);
    const turn = car.yawRate * age;
    // Velocity turns with the car, so the path is an arc; the half-way direction gives its end point.
    const rotate = (angle: number) => ({
      x: car.vx * Math.cos(angle) + car.vz * Math.sin(angle),
      z: car.vz * Math.cos(angle) - car.vx * Math.sin(angle),
    });
    const middle = rotate(turn / 2);
    const end = rotate(turn);
    const fade = Math.exp((-CORRECTION_RATE * (now - this.errorAt)) / 1000);
    return {
      ...this.initial,
      ...car,
      x: car.x + middle.x * age + this.error.x * fade,
      z: car.z + middle.z * age + this.error.z * fade,
      heading: car.heading + turn + this.error.heading * fade,
      y: Math.max(0, car.y + (car.y > 0 || car.vy > 0 ? car.vy * age - 12 * age * age : 0)),
      vx: end.x,
      vz: end.z,
    };
  }
}
