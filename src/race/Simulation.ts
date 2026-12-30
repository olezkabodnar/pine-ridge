import { carConfig, type CarConfig } from '../config/car';
import { damageConfig } from '../config/damage';
import { collideWithBarriers } from '../physics/barriers';
import { bumpCars } from '../physics/carContact';
import { stuntConfig } from '../config/stunts';
import { mod } from '../core/math';
import { createCarState, localVelocity, noControls, stepCar, type CarState, type Controls } from '../physics/carPhysics';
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

export type StuntEvent = 'boost' | 'jump' | 'land' | 'sharks' | 'lava' | 'bomb' | 'fall';

/** A flying car keeps its speed and cannot steer. */
const inAir = (cfg: CarConfig): CarConfig => ({ ...cfg, grip: 0, handbrakeGrip: 0, stunGripFactor: 0, rollingDrag: 0, stunDecel: 0, maxSlipAngle: Math.PI, empDecel: 0, slide: null });

export type PitStatus = 'none' | 'tooFast' | 'repairing';

/** One car on one track. No rendering, sound or input, so it can also run on a server. */
export class CarSimulation {
  readonly car: CarState;
  projection: TrackProjection;
  offRoad = false;
  pitStatus: PitStatus = 'none';
  /** Seconds since the start. Decides when lava bombs land, so it is the same for all players. */
  clock = 0;
  /** Seconds left under water, or on the ground after falling off the loop. */
  sunkFor = 0;
  /** Speed of the last step's impact with a rail. Cars do not count. */
  railImpact = 0;
  onStunt: (event: StuntEvent) => void = () => {};
  /** Dropping from the loop. The car is then where the simulation says, not on the loop's road. */
  private falling = false;
  private boostFor = 0;
  private safeFor = 0;
  private currentDamage = noDamage();
  private handling: CarConfig;
  /** Loops need the normal grip, also in drift mode. */
  private loopHandling: CarConfig;

  constructor(readonly path: TrackPath, grid: GridPlace = SOLO_GRID, private readonly base: CarConfig = carConfig) {
    this.handling = this.currentHandling(base);
    this.loopHandling = this.currentHandling(carConfig);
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
    this.handling = this.currentHandling(this.base);
    this.loopHandling = this.currentHandling(carConfig);
  }

  /** Handling for this road surface and the damage taken so far. */
  private currentHandling(base: CarConfig): CarConfig {
    const { cornering, grip } = this.path.config.surface;
    const surface = { ...base, maxLateralAccel: base.maxLateralAccel * cornering, grip: base.grip * grip };
    return damagedConfig(surface, this.currentDamage);
  }

  /** Returns the speed of the hardest impact. Bumping `others` does no damage; barriers do. */
  step(controls: Controls, others: readonly CarState[] = []): number {
    const { roadHalfWidth } = this.path.config;
    this.clock += STEP;
    this.railImpact = 0;
    if (this.sunkFor > 0) return this.sink();
    const loop = !this.car.air && this.path.inLoop(this.projection.distance) ? this.path.loop : null;
    if (loop) this.rideLoop(loop);
    const height = this.projection.height + this.car.y;
    const from = { x: this.car.x, z: this.car.z };
    // A ghost turns solid only once it is clear of other cars
    const inside = this.car.ghost > 0 && others.some((o) => Math.hypot(o.x - this.car.x, o.z - this.car.z) < 4.5);
    if (inside) this.car.ghost = Math.max(this.car.ghost, 2 * STEP);
    if (this.car.air) stepCar(this.car, noControls(), inAir(this.handling), false, STEP);
    else stepCar(this.car, controls, loop ? this.loopHandling : this.handling, this.offRoad, STEP);
    if (loop && !this.car.air) {
      // The way round is longer than the piece of the lap below it
      const { tx, tz } = this.projection;
      const extra = ((this.car.x - from.x) * tx + (this.car.z - from.z) * tz) * (1 - 1 / loop.shape.stretch);
      this.car.x -= tx * extra;
      this.car.z -= tz * extra;
    }
    let bump = 0;
    for (const other of others) if (this.car.ghost === 0 && other.ghost === 0) bump = Math.max(bump, bumpCars(this.car, other));
    this.projection = this.path.project(this.car.x, this.car.z, this.projection.index);
    // Angle from the direction of the track, before the impact turns the car
    const angle = this.trackAngle();
    const wall = this.falling ? Infinity : this.path.barrierAt(this.projection.distance);
    const impact = collideWithBarriers(this.car, this.projection, wall - this.sideReach());
    this.railImpact = impact;
    if (impact > 0 && this.car.shield === 0) {
      const side = Math.sign(this.projection.lateral);
      const damage = addImpact(this.damage, impact, -Math.sin(angle) * side, Math.cos(angle) * side);
      if (damage !== this.damage) this.damage = damage;
    }
    this.offRoad = Math.abs(this.projection.lateral) > roadHalfWidth + 0.8 && !this.inPitLane();
    if (this.path.config.stunts) this.doStunts(height);
    this.pitStatus = this.checkPit();
    if (this.pitStatus === 'repairing') this.damage = repair(this.damage, damageConfig.repairRate * STEP);
    return Math.max(impact, bump);
  }

  /** False off the road, in the air, on the loop and after falling. */
  get canDrift(): boolean {
    return !this.offRoad && !this.car.air && this.sunkFor === 0 && !this.path.inLoop(this.projection.distance);
  }

  /** The car as other players should predict it: on the loop it gets around the lap more slowly than it drives. */
  get shared(): CarState {
    const { loop } = this.path;
    if (!loop || this.car.air || !this.path.inLoop(this.projection.distance)) return this.car;
    const { stretch } = loop.shape;
    return { ...this.car, vx: this.car.vx / stretch, vz: this.car.vz / stretch };
  }

  /** Gravity, and the bends of the road, while the car is on the loop. */
  private rideLoop({ from, shape }: NonNullable<TrackPath['loop']>): void {
    const { car, projection } = this;
    const { gravity, drift } = stuntConfig.loop;
    const { tx, tz, distance, lateral } = projection;
    const { position, forward, right, up } = shape.frame(distance - from, lateral);
    const bend = shape.bend(distance - from, lateral);
    const speed = car.vx * tx + car.vz * tz;

    if (up.y < 0 && speed * speed * bend.up + gravity * up.y < 0) {
      // Too slow to be pressed against the road
      Object.assign(car, {
        x: position.x, y: position.y - projection.height, z: position.z,
        vx: forward.x * speed, vy: forward.y * speed, vz: forward.z * speed, yawRate: 0,
        heading: Math.atan2(forward.x, forward.z), air: true, ghost: 3, nitroActive: false,
      });
      this.falling = true;
      this.projection = this.path.project(car.x, car.z);
      return;
    }

    const ahead = -gravity * forward.y * STEP;
    const aside = -gravity * right.y * STEP;
    const turn = bend.right * speed * drift * STEP;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const { vx, vz } = car;
    // The track's right is (-tz, tx)
    car.vx = vx * cos + vz * sin + tx * ahead - tz * aside;
    car.vz = vz * cos - vx * sin + tz * ahead + tx * aside;
    car.heading += turn;
  }

  private doStunts(height: number): void {
    this.fly(height);
    if (this.sunkFor > 0) return;
    this.boost();
    this.dodgeBombs();
  }

  /** `height` is where the car was before this step. `car.y` is its height above the road, or above where the road would be. */
  private fly(height: number): void {
    const { car, projection, path } = this;
    const { gravity, ramp, lip } = stuntConfig.jump;
    const gap = path.gapAt(projection.distance);
    if (!car.air) {
      if (!gap) return;
      const along = car.vx * projection.tx + car.vz * projection.tz;
      const atLip = projection.distance - gap.from < 5;
      car.air = true;
      car.vy = atLip ? Math.max(0, along) * ((2 * lip) / ramp) : 0;
      this.onStunt('jump');
    }
    car.vy -= gravity * STEP;
    car.y = height + car.vy * STEP - projection.height;
    if (this.falling) {
      if (car.y > 0) return;
      Object.assign(car, { y: 0, vx: 0, vy: 0, vz: 0, ghost: 1 });
      this.sunkFor = stuntConfig.loop.downFor;
      this.damage = addImpact(this.damage, stuntConfig.loop.impact, 1, 0);
      this.onStunt('fall');
    } else if (gap) {
      if (projection.height + car.y < stuntConfig.liquid) this.fallIn(gap.over);
    } else if (car.y < -1) this.fallIn(this.nearestGap().over); // hit the far wall
    else if (car.y <= 0) {
      Object.assign(car, { y: 0, vy: 0, air: false });
      this.onStunt('land');
    }
  }

  private nearestGap() {
    const off = (g: { from: number }) => Math.abs(g.from - this.projection.distance);
    return this.path.gaps.reduce((a, b) => (off(b) < off(a) ? b : a));
  }

  private fallIn(into: 'sharks' | 'lava'): void {
    this.sunkFor = stuntConfig.jump.sunk;
    Object.assign(this.car, { vx: 0, vz: 0, vy: 0, yawRate: 0, nitroActive: false, ghost: 1 }); // a ghost, so nobody bumps into it
    this.onStunt(into);
  }

  /** Goes under, then comes back on the other side. */
  private sink(): number {
    const { car, path } = this;
    this.sunkFor -= STEP;
    if (!this.falling) car.y -= 1.8 * STEP;
    if (this.sunkFor > 0) return 0;
    this.sunkFor = 0;
    const at = path.pointAt((this.falling && path.loop ? path.loop.to : this.nearestGap().to) + 6, 0);
    this.falling = false;
    const speed = stuntConfig.jump.restart;
    Object.assign(car, { x: at.x, z: at.z, y: 0, vy: 0, air: false, heading: Math.atan2(at.tx, at.tz), vx: at.tx * speed, vz: at.tz * speed, ghost: 2 });
    this.projection = path.project(car.x, car.z);
    return 0;
  }

  private boost(): void {
    const { car, path, projection } = this;
    const cfg = stuntConfig.boost;
    this.boostFor = Math.max(0, this.boostFor - STEP);
    const on = !car.air && path.config.stunts!.boosts.some((b) => {
      const d = mod(projection.distance - b.at + path.length / 2, path.length) - path.length / 2;
      return Math.abs(d) < cfg.length / 2 && Math.abs(projection.lateral - b.side) < cfg.halfWidth + 0.6;
    });
    if (on) {
      if (this.boostFor === 0) this.onStunt('boost');
      this.boostFor = cfg.effectTime;
      if (localVelocity(car).forward < cfg.topSpeed) {
        car.vx += Math.sin(car.heading) * cfg.accel * STEP;
        car.vz += Math.cos(car.heading) * cfg.accel * STEP;
      }
    }
    // Shows the flames
    if (this.boostFor > 0) car.nitroActive = true;
  }

  private dodgeBombs(): void {
    const { car, path } = this;
    const cfg = stuntConfig.bomb;
    this.safeFor = Math.max(0, this.safeFor - STEP);
    if (this.safeFor > 0 || car.ghost > 0 || car.y > 1.5) return;
    for (const { at, side, every, first } of path.config.stunts!.bombs) {
      if (this.clock < first || (this.clock - first) % every > cfg.danger) continue;
      const p = path.pointAt(at, side);
      if (Math.hypot(p.x - car.x, p.z - car.z) > cfg.radius) continue;
      this.safeFor = 2;
      if (car.shield > 0) car.shield = 0;
      else {
        car.stun = cfg.stun;
        this.damage = addImpact(this.damage, cfg.impact, 1, 0);
      }
      this.onStunt('bomb');
    }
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
