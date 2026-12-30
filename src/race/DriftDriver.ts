import type { BotSkill } from '../config/bots';
import { driftScoring } from '../config/drift';
import { angleDelta, clamp } from '../core/math';
import { localVelocity, type CarState, type Controls } from '../physics/carPhysics';
import { RacingDriver } from './RacingDriver';
import type { CarSimulation } from './Simulation';

const LOOK_AHEAD = 100;
const BRAKING = 14;
/** Bends sharper than this can be slid through. */
const CORNER = 0.012;

/** Drives like a racing bot on the straights, and throws the car sideways into the corners. */
export class DriftDriver extends RacingDriver {
  private inCorner = false;
  private slides = false;

  constructor(skill: BotSkill, random: () => number) {
    super(skill.race, random);
    this.drift = skill.drift;
  }

  private readonly drift: BotSkill['drift'];

  override drive(sim: CarSimulation, items: null, rivals: readonly CarState[], dt: number): Controls {
    const controls = super.drive(sim, items, rivals, dt);
    const { car, path, projection } = sim;
    const speed = Math.hypot(car.vx, car.vz);
    const bendAt = (metres: number) => Math.abs(path.at(projection.index + Math.round(metres / path.spacing)).curvature);

    const corner = bendAt(speed * 0.25) > CORNER;
    if (corner && !this.inCorner) this.slides = this.random() < this.drift.chance;
    this.inCorner = corner;
    if (!corner || !this.slides || !sim.canDrift || this.isReversing || speed < driftScoring.minSpeed || car.stun > 0) return controls;

    // While sliding, what counts is where the car is going, not where it points
    const target = path.pointAt(projection.distance + 6 + speed * 0.4, this.side * 0.5);
    const error = angleDelta(Math.atan2(car.vx, car.vz), Math.atan2(target.x - car.x, target.z - car.z));
    let limit = Infinity;
    for (let d = 0; d < LOOK_AHEAD; d += path.spacing) limit = Math.min(limit, Math.sqrt(this.drift.pace / Math.max(bendAt(d), 0.001) + 2 * BRAKING * d));
    const slow = speed > limit + 1;
    const { forward, right } = localVelocity(car);
    const sliding = Math.atan2(Math.abs(right), forward) > driftScoring.minAngle;
    return { throttle: slow ? 0 : 1, brake: slow ? 1 : 0, steer: clamp(-error * 5, -1, 1), handbrake: !slow && !sliding, nitro: false };
  }
}
