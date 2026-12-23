import { airConfig as air, arena, arenaCar as cfg, padConfig, wallConfig, type Team } from '../config/arena';
import { damp } from '../core/math';
import { bumpCars } from '../physics/carContact';
import { createCarState, noControls, stepCar, type CarState, type Controls } from '../physics/carPhysics';
import { flatten, forwardOf, rightOf, tilt, tipOver } from '../physics/tilt';
import { curveAt, eachWall, kickoffPlace, surfaceAt } from './geometry';

export type ArenaControls = Controls & { jump: boolean };
export const noArenaControls = (): ArenaControls => ({ ...noControls(), jump: false });

/** The car is two balls, one over each axle. */
const RADIUS = 1.05;
const AXLE = 1.1;
/** How far the surface may drop away in one step before the car leaves it. */
const REACH = 0.5;

/** Puts a car exactly on the floor, curve or wall next to it. Returns false if there is none. */
export function settle(s: CarState): boolean {
  const { distance, up } = surfaceAt(s);
  if (distance > REACH) return false;
  s.x -= up.x * distance;
  s.y -= up.y * distance;
  s.z -= up.z * distance;
  tipOver(s, up, true);
  return true;
}

/** A car that can jump, flip, fly and drive up walls. */
export class ArenaCar {
  readonly state: CarState;
  private jumpHeld = false;
  /** Seconds left in which the second jump is possible. */
  private secondJump = 0;

  constructor(team: Team, index: number) {
    const { x, z, heading } = kickoffPlace(team, index);
    this.state = { ...createCarState(x, z, heading, cfg), nitro: padConfig.start };
  }

  /** Returns the speed of the hardest impact. */
  step(c: ArenaControls, others: readonly CarState[], dt: number): number {
    const s = this.state;
    const pressed = c.jump && !this.jumpHeld;
    this.jumpHeld = c.jump;
    s.flip = Math.max(0, s.flip - dt);

    if (s.air) this.fly(c, pressed, dt);
    else this.drive(c, pressed, dt);

    let impact = 0;
    for (const other of others) impact = Math.max(impact, bumpCars(s, other));
    return Math.max(impact, this.hitWalls());
  }

  /** Drives as on flat ground, then lays that movement on the surface. */
  private drive(c: ArenaControls, jump: boolean, dt: number): void {
    const s = this.state;
    const up = { upX: s.upX, upY: s.upY, upZ: s.upZ };
    const place = { x: s.x, z: s.z };
    const flat = flatten(up, { x: s.vx, y: s.vy, z: s.vz });
    Object.assign(s, { x: 0, z: 0, vx: flat.x, vz: flat.z, upX: 0, upY: 1, upZ: 0 });
    stepCar(s, c, cfg, false, dt);
    const move = tilt(up, s.x, s.z);
    const v = tilt(up, s.vx, s.vz);
    Object.assign(s, up, { x: place.x + move.x, y: s.y + move.y, z: place.z + move.z });

    // The part of gravity that pulls along the surface
    const pull = wallConfig.gravity * dt;
    s.vx = v.x + up.upX * up.upY * pull;
    s.vy = v.y + (up.upY * up.upY - 1) * pull;
    s.vz = v.z + up.upZ * up.upY * pull;

    if (jump) {
      this.leave(air.jumpSpeed);
      this.secondJump = air.secondJumpWindow;
    } else if (!settle(s)) this.leave(0);
    else if (s.upY < wallConfig.steep && Math.hypot(s.vx, s.vy, s.vz) < wallConfig.minSpeed) this.leave(1.5);
  }

  /** Lets go of the surface, moving away from it at `speed`. */
  private leave(speed: number): void {
    const s = this.state;
    s.air = true;
    s.vx += s.upX * speed;
    s.vy += s.upY * speed;
    s.vz += s.upZ * speed;
  }

  private fly(c: ArenaControls, pressed: boolean, dt: number): void {
    const s = this.state;
    this.secondJump = Math.max(0, this.secondJump - dt);
    const f = forwardOf(s);
    if (pressed && this.secondJump > 0) {
      this.secondJump = 0;
      const ahead = c.throttle - c.brake;
      const length = Math.hypot(ahead, c.steer);
      if (length > 0) {
        // Flip in the direction being held
        const r = rightOf(s);
        const [a, b] = [(ahead / length) * air.flipSpeed, (c.steer / length) * air.flipSpeed];
        s.vx += f.x * a + r.x * b;
        s.vz += f.z * a + r.z * b;
        s.vy = Math.max(s.vy, air.flipLift);
        s.flip = air.flipTime;
      } else s.vy = air.secondJumpSpeed;
    }

    s.yawRate += (-c.steer * air.turnRate - s.yawRate) * damp(8, dt);
    s.heading += s.yawRate * dt;
    s.nitroActive = c.nitro && s.nitro > 0;
    if (s.nitroActive) {
      s.nitro = Math.max(0, s.nitro - dt / cfg.nitro.duration);
      s.vx += f.x * air.nitroForward * dt;
      // Does not climb faster than this on nitro, but a car that shoots off a wall may
      if (s.vy < air.maxClimb) s.vy += (air.nitroLift + f.y * air.nitroForward) * dt;
      s.vz += f.z * air.nitroForward * dt;
    }
    const speed = Math.hypot(s.vx, s.vz);
    if (speed > air.maxSpeed) {
      s.vx *= air.maxSpeed / speed;
      s.vz *= air.maxSpeed / speed;
    }
    s.vy -= air.gravity * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    if (s.y > arena.ceiling - 1.5) {
      s.y = arena.ceiling - 1.5;
      s.vy = Math.min(0, s.vy);
    }
    this.level(dt);
    this.land();
  }

  /** Turns the wheels back down while in the air. */
  private level(dt: number): void {
    const s = this.state;
    const side = Math.hypot(s.upX, s.upZ);
    if (side < 1e-6) return void Object.assign(s, { upX: 0, upY: 1, upZ: 0 });
    const angle = Math.max(0, Math.atan2(side, s.upY) - air.levelRate * dt);
    const next = Math.sin(angle) / side;
    Object.assign(s, { upX: s.upX * next, upY: Math.cos(angle), upZ: s.upZ * next });
  }

  private land(): void {
    const s = this.state;
    const { distance, up } = surfaceAt(s);
    if (distance > 0) return;
    const into = s.vx * up.x + s.vy * up.y + s.vz * up.z;
    if (into > 0) return;
    s.x -= up.x * distance;
    s.y -= up.y * distance;
    s.z -= up.z * distance;
    s.vx -= up.x * into;
    s.vy -= up.y * into;
    s.vz -= up.z * into;
    // Only the wheels hold on
    if (s.upX * up.x + s.upY * up.y + s.upZ * up.z < 0.5) return;
    if (up.y < wallConfig.steep && Math.hypot(s.vx, s.vy, s.vz) < wallConfig.minSpeed) return;
    tipOver(s, up, false);
    s.air = false;
    this.secondJump = 0;
  }

  private hitWalls(): number {
    const s = this.state;
    let impact = 0;
    // On a wall, only the wheels touch it
    if (!s.air && s.upY < 0.7) return 0;
    for (const end of [-AXLE, AXLE]) {
      const f = forwardOf(s);
      const p = { x: s.x + f.x * end + s.upX * RADIUS, y: s.y + f.y * end + s.upY * RADIUS, z: s.z + f.z * end + s.upZ * RADIUS };
      // The wheels roll up the curve instead
      if (!s.air && (curveAt(p)?.radius ?? 0) >= wallConfig.minCurve) continue;
      eachWall(p, RADIUS, (nx, ny, nz, depth) => {
        s.x += nx * depth;
        s.y = Math.max(0, s.y + ny * depth);
        s.z += nz * depth;
        const into = -(s.vx * nx + s.vy * ny + s.vz * nz);
        if (into <= 0) return;
        impact = Math.max(impact, into);
        s.vx += nx * into * 1.15;
        s.vy += ny * into;
        s.vz += nz * into * 1.15;
      });
    }
    return impact;
  }
}
