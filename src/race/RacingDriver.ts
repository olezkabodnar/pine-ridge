import type { BotSkill } from '../config/bots';
import { carConfig } from '../config/car';
import { itemConfig, type HeldItem } from '../config/items';
import { stuntConfig } from '../config/stunts';
import { angleDelta, clamp, damp, lerp, mod } from '../core/math';
import type { ItemField } from '../items/ItemField';
import { localVelocity, noControls, type CarState, type Controls } from '../physics/carPhysics';
import { ZONES } from '../physics/damage';
import type { CarSimulation } from './Simulation';

const LOOK_AHEAD = 130;
const BRAKING = 16;
/** Furthest from the centre line it drives on purpose. */
const MAX_SIDE = 5.6;

/** Drives a bot around the track and decides when to use items. */
export class RacingDriver {
  /** Offset from the centre line it likes, so bots do not all drive in one line. */
  private readonly habit: number;
  protected side: number;
  private stuckFor = 0;
  private reverseFor = 0;
  private lostFor = 0;
  private useIn = 0;
  private waitingWith: string = '';
  private boxes: { distance: number; side: number }[] | null = null;

  constructor(protected readonly skill: BotSkill['race'], protected readonly random: () => number) {
    this.habit = (random() - 0.5) * 6;
    this.side = this.habit;
  }

  /** `rivals` are the other cars. */
  drive(sim: CarSimulation, items: ItemField | null, rivals: readonly CarState[], dt: number): Controls {
    const { car, path, projection } = sim;
    const { skill } = this;
    const speed = localVelocity(car).forward;

    this.side += (this.chooseSide(sim, items, rivals, speed) - this.side) * damp(2.2, dt);
    const target = path.pointAt(projection.distance + 6 + speed * 0.35, this.side);
    const error = angleDelta(car.heading, Math.atan2(target.x - car.x, target.z - car.z));
    const steer = clamp(-error * 4, -1, 1);

    if (this.recover(sim, speed, dt)) return { ...noControls(), brake: 1, steer: -steer };

    // Fastest speed from which every bend ahead can still be made
    const grip = carConfig.maxLateralAccel * path.config.surface.cornering * skill.cornering;
    const cruise = carConfig.topSpeed * skill.topSpeed;
    let limit = Infinity;
    let sharpest = 0;
    for (let d = 0; d < LOOK_AHEAD; d += path.spacing) {
      const bend = Math.abs(path.at(projection.index + Math.round(d / path.spacing)).curvature);
      sharpest = Math.max(sharpest, bend);
      limit = Math.min(limit, Math.sqrt(grip / Math.max(bend, 0.001) + 2 * BRAKING * d));
    }
    const straight = sharpest < 1 / 220 && Math.abs(error) < 0.12;
    const nitro = straight && (car.nitroActive ? car.nitro > 0.05 : car.nitro > skill.nitroFrom);
    // Faster than it likes to go, for example after a boost pad, it only rolls
    return { throttle: speed < Math.min(limit, cruise) || nitro ? 1 : 0, brake: speed > limit + 1.5 && !nitro ? 1 : 0, steer, handbrake: false, nitro };
  }

  /** Backing away from a rail. */
  protected get isReversing(): boolean {
    return this.reverseFor > 0;
  }

  /** Returns the slot to use now, or null. */
  chooseItem(sim: CarSimulation, items: ItemField, rivals: readonly CarState[], leading: boolean, dt: number): number | null {
    const held = items.held.join();
    if (held !== this.waitingWith) {
      this.waitingWith = held;
      this.useIn = lerp(...this.skill.itemDelay, this.random());
    }
    this.useIn -= dt;
    if (this.useIn > 0 || sim.car.stun > 0) return null;
    const slot = items.held.findIndex((item) => item !== null && this.isUseful(item, sim, items, rivals, leading));
    if (slot >= 0) return slot;
    // Looking for cars behind takes time, so it is not done every step
    this.useIn = 0.25;
    return null;
  }

  private isUseful(item: HeldItem, sim: CarSimulation, items: ItemField, rivals: readonly CarState[], leading: boolean): boolean {
    const { car, path, projection, damage } = sim;
    const gap = (r: CarState) => path.fromStart((path.project(r.x, r.z).distance - projection.distance + path.length) % path.length);
    switch (item) {
      case 'nitro':
        return car.nitro < 0.4;
      case 'repair':
        return ZONES.some((zone) => damage[zone] > 0.2);
      case 'oil':
      case 'mine':
        return rivals.some((r) => Math.hypot(r.x - car.x, r.z - car.z) < 45 && gap(r) < -5 && gap(r) > -45);
      case 'emp':
        return rivals.some((r) => Math.hypot(r.x - car.x, r.z - car.z) < itemConfig.empRadius * 0.8);
      case 'shield':
      case 'ghost':
        return items.threatened || rivals.some((r) => Math.hypot(r.x - car.x, r.z - car.z) < 25);
      default:
        // Rockets chase the car ahead, so they are no use to the leader
        return !leading;
    }
  }

  private chooseSide(sim: CarSimulation, items: ItemField | null, rivals: readonly CarState[], speed: number): number {
    const { car, path, projection } = sim;
    const ahead = (distance: number) => path.fromStart((distance - projection.distance + path.length) % path.length);
    let side = this.habit;

    if (items?.held.includes(null)) {
      this.boxes ??= items.boxes.map((b) => {
        const p = path.project(b.x, b.z);
        return { distance: p.distance, side: p.lateral };
      });
      let best = Infinity;
      this.boxes.forEach((box, i) => {
        const d = ahead(box.distance);
        if (d < 4 || d > 60 || items.boxes[i].returnsIn > 0 || Math.abs(box.side) > MAX_SIDE) return;
        const effort = Math.abs(box.side - projection.lateral) + d * 0.1;
        if (effort < best) [best, side] = [effort, box.side];
      });
    }

    const { stunts } = path.config;
    let nearestPad = 70;
    for (const pad of stunts?.boosts ?? []) {
      const d = ahead(mod(pad.at, path.length));
      const effort = d + Math.abs(pad.side - projection.lateral) * 3;
      if (d > 0 && effort < nearestPad) [nearestPad, side] = [effort, pad.side];
    }

    /** Passes something at `at` on the side with more room. */
    const pass = (at: number, room: number) => {
      if (Math.abs(side - at) > room) return;
      side = at + (at > 0 ? -room : room);
    };
    for (const r of rivals) {
      const [dx, dz] = [r.x - car.x, r.z - car.z];
      if (Math.abs(dx) > 25 || Math.abs(dz) > 25) continue;
      const forward = dx * projection.tx + dz * projection.tz;
      const slower = Math.hypot(r.vx, r.vz) < speed + 2;
      if (forward > 1 && forward < 22 && slower) pass(projection.lateral - dx * projection.tz + dz * projection.tx, 3.2);
    }
    if (items && this.skill.avoidsTraps) {
      for (const trap of items.traps.values()) {
        const [dx, dz] = [trap.x - car.x, trap.z - car.z];
        const forward = dx * projection.tx + dz * projection.tz;
        if (forward > 0 && forward < 45) pass(projection.lateral - dx * projection.tz + dz * projection.tx, 3.8);
      }
    }
    if (this.skill.avoidsTraps) {
      const { radius, danger } = stuntConfig.bomb;
      for (const bomb of stunts?.bombs ?? []) {
        const d = ahead(bomb.at);
        if (d < -2 || d > 60) continue;
        // Will it land while the car is there?
        const arrival = sim.clock + Math.max(0, d) / Math.max(speed, 10) - bomb.first;
        const phase = mod(arrival + 0.4, bomb.every);
        if (arrival > -0.4 && phase < danger + 0.8) pass(bomb.side, radius + 1);
      }
    }
    return clamp(side, -MAX_SIDE, MAX_SIDE);
  }

  /** Backs away from rails. If that keeps failing, puts the car back on the road. Returns true while reversing. */
  private recover(sim: CarSimulation, speed: number, dt: number): boolean {
    const { car, path, projection } = sim;
    if (car.stun > 0 || car.air) return false;
    const stalled = path.inLoop(projection.distance) && speed < 8;
    const slow = Math.abs(speed) < 3 || stalled;
    this.lostFor = slow || this.reverseFor > 0 ? this.lostFor + dt : Math.max(0, this.lostFor - dt);
    if (this.lostFor > 6) {
      // Without a run-up the loop cannot be done, so it goes on behind it
      const p = path.pointAt(path.loop && path.inLoop(projection.distance) ? path.loop.to + 6 : projection.distance, 0);
      Object.assign(car, { x: p.x, z: p.z, heading: Math.atan2(p.tx, p.tz), vx: 0, vz: 0, yawRate: 0 });
      this.lostFor = this.reverseFor = this.stuckFor = 0;
      return false;
    }
    if (this.reverseFor > 0) {
      this.reverseFor -= dt;
      return true;
    }
    this.stuckFor = slow ? this.stuckFor + dt : 0;
    if (this.stuckFor < 1.2) return false;
    this.stuckFor = 0;
    this.reverseFor = 1.1;
    return true;
  }
}
