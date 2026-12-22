import { arena, ballConfig, type Team } from '../config/arena';
import { angleDelta, clamp } from '../core/math';
import type { CarState } from '../physics/carPhysics';
import { noArenaControls, type ArenaControls } from './ArenaCar';
import type { Ball } from './ball';
import type { Pad } from './geometry';

/** A computer opponent: gets behind the ball and drives it towards the other goal. */
export class Bot {
  private stuckFor = 0;
  private reverseFor = 0;

  constructor(private readonly team: Team) {}

  think(car: CarState, ball: Ball, pads: readonly Pad[], dt: number): ArenaControls {
    const c = noArenaControls();
    const attack = this.team === 0 ? 1 : -1;
    const distance = Math.hypot(ball.x - car.x, ball.z - car.z);

    // Where the ball will be when the car gets there
    const ahead = clamp(distance / 32, 0, 1.3);
    const bx = clamp(ball.x + ball.vx * ahead, -arena.halfWidth + 3, arena.halfWidth - 3);
    const bz = clamp(ball.z + ball.vz * ahead, -arena.halfLength - 2, arena.halfLength + 2);
    const toGoal = Math.atan2(-bx, attack * arena.halfLength - bz);
    const behind = (bz - car.z) * attack > 1;

    let tx = bx;
    let tz = bz;
    if (behind) {
      // Aim for the side of the ball that faces away from the goal
      const back = clamp(distance * 0.45, 1, 10);
      tx -= Math.sin(toGoal) * back;
      tz -= Math.cos(toGoal) * back;
    } else {
      // Go round the ball instead of pushing it towards the own goal
      const side = car.x > bx ? 1 : -1;
      const room = Math.abs(bx + side * 9) < arena.halfWidth - 3 ? side : -side;
      tx += room * 9;
      tz -= attack * 14;
    }
    // Fetch nitro if the ball is far away
    if (car.nitro < 0.2 && distance > 30) {
      const pad = pads.find((p) => p.returnsIn === 0 && Math.hypot(p.x - car.x, p.z - car.z) < 18 && (bz - p.z) * attack > 0);
      if (pad) [tx, tz] = [pad.x, pad.z];
    }
    tz = clamp(tz, -arena.halfLength + 2, arena.halfLength - 2);

    const turn = angleDelta(car.heading, Math.atan2(tx - car.x, tz - car.z));
    c.steer = clamp(-turn * 3, -1, 1);
    c.throttle = 1;
    c.handbrake = Math.abs(turn) > 1.5 && Math.hypot(car.vx, car.vz) > 14;
    c.nitro = Math.abs(turn) < 0.22 && behind && (distance > 22 || distance < 9) && car.y === 0;

    // Jump at balls overhead, but not when they are out of reach
    const high = ball.y - ballConfig.radius;
    if (behind && distance < 7.5 && high > 1.6 && high < 5 && Math.abs(turn) < 0.6 && car.y === 0) c.jump = true;

    // Back away from walls
    const speed = Math.hypot(car.vx, car.vz);
    this.stuckFor = speed < 1.5 ? this.stuckFor + dt : 0;
    if (this.stuckFor > 0.6) {
      this.reverseFor = 0.8;
      this.stuckFor = 0;
    }
    if (this.reverseFor > 0) {
      this.reverseFor -= dt;
      return { ...noArenaControls(), brake: 1, steer: -c.steer };
    }
    return c;
  }
}
