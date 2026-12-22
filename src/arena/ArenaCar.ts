import { airConfig as air, arenaCar as cfg, padConfig, type Team } from '../config/arena';
import { damp } from '../core/math';
import { bumpCars } from '../physics/carContact';
import { createCarState, noControls, stepCar, type CarState, type Controls } from '../physics/carPhysics';
import { eachWall, kickoffPlace } from './geometry';

export type ArenaControls = Controls & { jump: boolean };
export const noArenaControls = (): ArenaControls => ({ ...noControls(), jump: false });

/** The car is two circles, one over each axle. */
const RADIUS = 1.05;
const AXLE = 1.1;

/** A car that can jump, flip and fly. */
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

    if (s.y > 0 || s.vy > 0) this.fly(c, pressed, dt);
    else {
      stepCar(s, c, cfg, false, dt);
      if (pressed) {
        s.vy = air.jumpSpeed;
        this.secondJump = air.secondJumpWindow;
      }
    }

    let impact = 0;
    for (const other of others) if (Math.abs(other.y - s.y) < 1.5) impact = Math.max(impact, bumpCars(s, other));
    for (const end of [-AXLE, AXLE]) {
      const p = { x: s.x + Math.sin(s.heading) * end, y: s.y, z: s.z + Math.cos(s.heading) * end };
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

  private fly(c: ArenaControls, pressed: boolean, dt: number): void {
    const s = this.state;
    const [sin, cos] = [Math.sin(s.heading), Math.cos(s.heading)];
    this.secondJump = Math.max(0, this.secondJump - dt);
    if (pressed && this.secondJump > 0) {
      this.secondJump = 0;
      const ahead = c.throttle - c.brake;
      const length = Math.hypot(ahead, c.steer);
      if (length > 0) {
        // Flip in the direction being held
        const [f, r] = [(ahead / length) * air.flipSpeed, (c.steer / length) * air.flipSpeed];
        s.vx += sin * f - cos * r;
        s.vz += cos * f + sin * r;
        s.vy = Math.max(s.vy, air.flipLift);
        s.flip = air.flipTime;
      } else s.vy = air.secondJumpSpeed;
    }

    s.yawRate += (-c.steer * air.turnRate - s.yawRate) * damp(8, dt);
    s.heading += s.yawRate * dt;
    s.nitroActive = c.nitro && s.nitro > 0;
    if (s.nitroActive) {
      s.nitro = Math.max(0, s.nitro - dt / cfg.nitro.duration);
      s.vx += sin * air.nitroForward * dt;
      s.vz += cos * air.nitroForward * dt;
      s.vy += air.nitroLift * dt;
    }
    const speed = Math.hypot(s.vx, s.vz);
    if (speed > air.maxSpeed) {
      s.vx *= air.maxSpeed / speed;
      s.vz *= air.maxSpeed / speed;
    }
    s.vy = Math.min(s.vy - air.gravity * dt, 16);
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.z += s.vz * dt;
    if (s.y > 0) return;
    s.y = 0;
    s.vy = 0;
    this.secondJump = 0;
  }
}
