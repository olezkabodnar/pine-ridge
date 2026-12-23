import { arena, arenaCar, ballConfig, type Team } from '../config/arena';
import { botSkills, type BotLevel } from '../config/bots';
import { angleDelta, clamp } from '../core/math';
import type { CarState } from '../physics/carPhysics';
import { noArenaControls, type ArenaControls } from './ArenaCar';
import type { Ball } from './ball';
import type { Pad } from './geometry';

/** A computer player: gets behind the ball and drives it towards the other goal, or covers for a team mate. */
export class Bot {
  private stuckFor = 0;
  private reverseFor = 0;

  private readonly skill;
  /** The ball as it was at the last look. */
  private seen: Ball | null = null;
  private lookIn = 0;
  private time = 0;

  constructor(private readonly team: Team, level: BotLevel = 'normal') {
    this.skill = botSkills[level].soccer;
  }

  /** `mates` are the other cars of its team. */
  think(car: CarState, now: Ball, pads: readonly Pad[], dt: number, mates: readonly CarState[] = []): ArenaControls {
    this.time += dt;
    this.lookIn -= dt;
    if (this.lookIn <= 0 || !this.seen) {
      this.seen = { ...now };
      this.lookIn = this.skill.reaction;
    }
    const ball = this.seen;
    const c = noArenaControls();
    const attack = this.team === 0 ? 1 : -1;
    const distance = Math.hypot(ball.x - car.x, ball.z - car.z);

    // Where the ball will be when the car gets there
    const pace = Math.hypot(car.vx, car.vy, car.vz);
    const onFloor = !car.air && car.upY > 0.9;
    const ahead = clamp(distance / (this.skill.brakes ? Math.max(pace, 22) : 32), 0, 1.3);
    const bx = clamp(ball.x + ball.vx * ahead, -arena.halfWidth + 3, arena.halfWidth - 3);
    const bz = clamp(ball.z + ball.vz * ahead, -arena.halfLength - 2, arena.halfLength + 2);
    const toGoal = Math.atan2(-bx, attack * arena.halfLength - bz) + this.skill.aimError * Math.sin(this.time * 1.7);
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
    // One car goes for the ball, the others stay between it and their own goal
    const toBall = (m: CarState) => Math.hypot(ball.x - m.x, ball.z - m.z) + ((ball.z - m.z) * attack > 0 ? 0 : 15);
    const ranking = mates.filter((m) => toBall(m) < toBall(car) - 2).length;
    const covering = ranking > 0;
    if (covering) {
      const wide = car.x > 0 ? 1 : -1;
      tx = bx * 0.5 + wide * 9 * ranking;
      tz = bz - attack * (14 + 12 * ranking);
      // Close to the own goal, wait in front of it and not on the curve beside it
      const line = arena.halfLength - arena.curve - 7 + 4 * Math.min(ranking, 2);
      if (tz * attack < -line) {
        tz = -attack * line;
        tx = clamp(tx, -arena.goalHalfWidth, arena.goalHalfWidth);
      }
    }
    // Fetch nitro if the ball is far away
    if (car.nitro < 0.2 && distance > 30) {
      const pad = pads.find((p) => p.returnsIn === 0 && Math.hypot(p.x - car.x, p.z - car.z) < 18 && (bz - p.z) * attack > 0);
      if (pad) [tx, tz] = [pad.x, pad.z];
    }
    tz = clamp(tz, -arena.halfLength + 2, arena.halfLength - 2);

    const turn = angleDelta(car.heading, Math.atan2(tx - car.x, tz - car.z));
    c.steer = clamp(-turn * 3, -1, 1);
    const arrived = covering && Math.hypot(tx - car.x, tz - car.z) < 7;
    let limit = arenaCar.topSpeed * this.skill.topSpeed;
    if (this.skill.brakes) {
      // Fastest speed at which the car can still turn tightly enough to reach the target
      const bend = Math.abs(turn) < Math.PI / 2 ? Math.abs(Math.sin(turn)) : 1;
      const radius = Math.hypot(tx - car.x, tz - car.z) / (2 * Math.max(bend, 0.01));
      const reach = Math.max(12, Math.sqrt(arenaCar.maxLateralAccel * radius) * 0.9);
      limit = Math.min(limit, reach);
      if (pace > reach + 4) c.brake = 1;
    }
    c.throttle = arrived || pace > limit ? 0 : 1;
    c.handbrake = Math.abs(turn) > 1.5 && pace > 14;
    // Not at kick-off: a boosted first hit goes straight into the goal
    const kickOff = Math.hypot(now.x, now.z) < 1 && Math.hypot(now.vx, now.vz) < 1;
    c.nitro = this.skill.nitro && !kickOff && !covering && Math.abs(turn) < 0.22 && behind && (distance > 22 || distance < 9) && onFloor;

    // Jump at balls overhead, but not when they are out of reach
    const high = ball.y - ballConfig.radius;
    if (this.skill.jumps && behind && distance < 7.5 && high > 1.6 && high < 5 && Math.abs(turn) < 0.6 && onFloor) c.jump = true;

    // Back away from walls
    this.stuckFor = pace < 1.5 && !arrived ? this.stuckFor + dt : 0;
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
