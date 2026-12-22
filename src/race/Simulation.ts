import { carConfig, type CarConfig } from '../config/car';
import { damageConfig } from '../config/damage';
import { collideWithBarriers } from '../physics/barriers';
import { bumpCars } from '../physics/carContact';
import { createCarState, stepCar, type CarState, type Controls } from '../physics/carPhysics';
import { addImpact, damagedConfig, isDamaged, noDamage, repair, type Damage } from '../physics/damage';
import type { TrackPath, TrackProjection } from '../tracks/TrackPath';

/** Fixed step, so handling is identical at any frame rate and on any machine. */
export const STEP = 1 / 120;

/** Starting place: metres behind the line, and metres right of the centre. */
export interface GridPlace {
  behind: number;
  right: number;
}
const SOLO_GRID: GridPlace = { behind: 8, right: 0 };

/** Two staggered columns, first seat in front. */
export const gridPlace = (slot: number): GridPlace => ({ behind: 8 + slot * 5, right: slot % 2 ? 3.2 : -3.2 });

export type PitStatus = 'none' | 'tooFast' | 'repairing';

/** One car on one track. No rendering, sound or input, so it can also run on a server. */
export class CarSimulation {
  readonly car: CarState;
  projection: TrackProjection;
  offRoad = false;
  pitStatus: PitStatus = 'none';
  private currentDamage = noDamage();
  private handling: CarConfig;

  constructor(readonly path: TrackPath, grid: GridPlace = SOLO_GRID) {
    this.handling = this.currentHandling();
    const start = path.at(-Math.round(grid.behind / path.spacing));
    const x = start.x + start.rx * grid.right;
    const z = start.z + start.rz * grid.right;
    this.car = createCarState(x, z, Math.atan2(start.tx, start.tz), carConfig);
    this.projection = path.project(x, z);
  }

  /** Replaced with a new object whenever it changes. */
  get damage(): Damage {
    return this.currentDamage;
  }

  set damage(damage: Damage) {
    this.currentDamage = damage;
    this.handling = this.currentHandling();
  }

  /** Handling for this road surface and the damage taken so far. */
  private currentHandling(): CarConfig {
    const { cornering, grip } = this.path.config.surface;
    const surface = { ...carConfig, maxLateralAccel: carConfig.maxLateralAccel * cornering, grip: carConfig.grip * grip };
    return damagedConfig(surface, this.currentDamage);
  }

  /** Returns the speed of the hardest impact. Bumping `others` does no damage; barriers do. */
  step(controls: Controls, others: readonly CarState[] = []): number {
    const { roadHalfWidth, barrierOffset } = this.path.config;
    // A ghost turns solid only once it is clear of other cars
    const inside = this.car.ghost > 0 && others.some((o) => Math.hypot(o.x - this.car.x, o.z - this.car.z) < 4.5);
    if (inside) this.car.ghost = Math.max(this.car.ghost, 2 * STEP);
    stepCar(this.car, controls, this.handling, this.offRoad, STEP);
    let bump = 0;
    for (const other of others) if (this.car.ghost === 0 && other.ghost === 0) bump = Math.max(bump, bumpCars(this.car, other));
    this.projection = this.path.project(this.car.x, this.car.z, this.projection.index);
    // Angle from the direction of the track, before the impact turns the car
    const angle = this.trackAngle();
    const impact = collideWithBarriers(this.car, this.projection, barrierOffset - this.sideReach());
    if (impact > 0 && this.car.shield === 0) {
      const side = Math.sign(this.projection.lateral);
      const damage = addImpact(this.damage, impact, -Math.sin(angle) * side, Math.cos(angle) * side);
      if (damage !== this.damage) this.damage = damage;
    }
    this.offRoad = Math.abs(this.projection.lateral) > roadHalfWidth + 0.8 && !this.inPitLane();
    this.pitStatus = this.checkPit();
    if (this.pitStatus === 'repairing') this.damage = repair(this.damage, damageConfig.repairRate * STEP);
    return Math.max(impact, bump);
  }

  private inPitLane(): boolean {
    const { pit, roadHalfWidth } = this.path.config;
    const d = this.path.fromStart(this.projection.distance);
    return this.projection.lateral > roadHalfWidth && d > pit.laneFrom && d < pit.laneTo;
  }

  private checkPit(): PitStatus {
    const { pit } = this.path.config;
    const d = this.path.fromStart(this.projection.distance);
    if (!isDamaged(this.damage) || !this.inPitLane() || d < pit.boxFrom || d > pit.boxTo) return 'none';
    return Math.hypot(this.car.vx, this.car.vz) > pit.speedLimit ? 'tooFast' : 'repairing';
  }

  /** How far the car extends towards the barrier. Grows as it turns to face it. */
  sideReach(): number {
    const angle = this.trackAngle();
    return Math.abs(Math.cos(angle)) * carConfig.halfWidth + Math.abs(Math.sin(angle)) * carConfig.halfLength;
  }

  /** Heading relative to the track. Positive is turned left. */
  private trackAngle(): number {
    return this.car.heading - Math.atan2(this.projection.tx, this.projection.tz);
  }
}
