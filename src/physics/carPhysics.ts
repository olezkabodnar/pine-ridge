import type { CarConfig } from '../config/car';
import { approach, clamp, damp, lerp } from '../core/math';
import { forwardOf, rightOf } from './tilt';

/** What a driver asks the car to do. Keyboard and, later, network players both produce this. */
export interface Controls {
  throttle: number;
  brake: number;
  /** -1 is full left, 1 is full right. */
  steer: number;
  handbrake: boolean;
  nitro: boolean;
}

/** Everything needed to simulate a car: plain data, so it can be copied or sent over a network. */
export interface CarState {
  x: number;
  z: number;
  /** 0 faces +Z. Increases when turning left. */
  heading: number;
  vx: number;
  vz: number;
  yawRate: number;
  steer: number;
  grip: number;
  /** Nitro left in the tank, from 0 to 1. */
  nitro: number;
  nitroActive: boolean;
  /** Seconds left of spinning out of control. */
  stun: number;
  /** Seconds of shield left. */
  shield: number;
  /** Seconds left of a weak engine and no nitro. */
  emp: number;
  /** Seconds left of passing through cars and items. */
  ghost: number;
  /** Height above the ground and vertical speed. Cars only leave the ground in the arena. */
  y: number;
  vy: number;
  /** Which way the roof points. Straight up, except on the walls of the arena. */
  upX: number;
  upY: number;
  upZ: number;
  /** True while no wheel touches anything. */
  air: boolean;
  /** Seconds left of a flip. */
  flip: number;
}

export const noControls = (): Controls => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false });

export function createCarState(x: number, z: number, heading: number, cfg: CarConfig): CarState {
  return { x, z, heading, vx: 0, vz: 0, yawRate: 0, steer: 0, grip: cfg.grip, nitro: 1, nitroActive: false, stun: 0, shield: 0, emp: 0, ghost: 0, y: 0, vy: 0, upX: 0, upY: 1, upZ: 0, air: false, flip: 0 };
}

/** Velocity split into the car's own forward and right directions. */
export function localVelocity(s: CarState): { forward: number; right: number } {
  const [f, r] = [forwardOf(s), rightOf(s)];
  return { forward: s.vx * f.x + s.vy * f.y + s.vz * f.z, right: s.vx * r.x + s.vy * r.y + s.vz * r.z };
}

function updateNitro(s: CarState, c: Controls, cfg: CarConfig, offRoad: boolean, dt: number): void {
  const { forward, right } = localVelocity(s);
  const enough = s.nitroActive ? s.nitro > 0 : s.nitro >= cfg.nitro.minToStart;
  s.nitroActive = c.nitro && c.throttle > 0 && forward > -0.5 && enough;
  if (s.nitroActive) {
    s.nitro = Math.max(0, s.nitro - dt / cfg.nitro.duration);
  } else if (!c.nitro) {
    const drifting = !offRoad && Math.abs(right) > cfg.nitro.driftSpeed;
    s.nitro = Math.min(1, s.nitro + dt / (drifting ? cfg.nitro.driftRefillTime : cfg.nitro.refillTime));
  }
}

/** In drift mode, a slide goes on while the throttle is held. */
function isHoldingSlide(s: CarState, c: Controls, { slide }: CarConfig, offRoad: boolean): boolean {
  if (!slide || offRoad || c.throttle === 0 || c.brake > 0) return false;
  const { forward, right } = localVelocity(s);
  return forward > slide.minSpeed && Math.atan2(Math.abs(right), forward) > slide.holdAngle;
}

/** Advances the car by one fixed step. */
export function stepCar(s: CarState, c: Controls, cfg: CarConfig, offRoad: boolean, dt: number): void {
  s.shield = Math.max(0, s.shield - dt);
  const stunned = s.stun > 0;
  s.stun = Math.max(0, s.stun - dt);
  s.ghost = Math.max(0, s.ghost - dt);
  const weak = s.emp > 0;
  s.emp = Math.max(0, s.emp - dt);
  if (stunned) c = noControls();
  else if (weak) c = { ...c, nitro: false };

  // Steering
  const returning = c.steer === 0 || c.steer * s.steer < 0;
  s.steer = approach(s.steer, clamp(c.steer, -1, 1), (returning ? cfg.steerReturnRate : cfg.steerRate) * dt);

  const speedNow = localVelocity(s).forward;
  const absSpeed = Math.abs(speedNow);
  const geometricYaw = (absSpeed * Math.tan(cfg.maxSteerAngle)) / cfg.wheelBase;
  const gripYaw = cfg.maxLateralAccel / Math.max(absSpeed, 1);
  let targetYaw = -s.steer * Math.min(geometricYaw, gripYaw) * Math.sign(speedNow);
  const slide = isHoldingSlide(s, c, cfg, offRoad) ? cfg.slide : null;
  if (c.handbrake) targetYaw *= cfg.handbrakeYawBoost;
  else if (slide) targetYaw *= slide.yawBoost;
  if (offRoad) targetYaw *= 0.8;
  s.yawRate += (targetYaw - s.yawRate) * damp(cfg.yawResponse, dt);
  s.heading += s.yawRate * dt;

  // Forward force. Above top speed, for example after nitro, the car slows back down to it.
  updateNitro(s, c, cfg, offRoad, dt);
  const topSpeed = cfg.topSpeed * (weak ? cfg.empTopSpeed : 1) + (s.nitroActive ? cfg.nitro.extraTopSpeed : 0);
  const engine = cfg.engineAccel + (s.nitroActive ? cfg.nitro.extraAccel : 0);
  let { forward, right } = localVelocity(s);
  if (weak && forward > topSpeed) forward = approach(forward, topSpeed, cfg.empDecel * dt);
  else if (c.throttle > 0) {
    const power = forward < 0 ? cfg.brakeDecel : engine * (1 - (forward / topSpeed) ** 2);
    forward += c.throttle * power * dt;
  }
  if (c.brake > 0) {
    if (forward > 0) forward = approach(forward, 0, c.brake * cfg.brakeDecel * dt);
    else if (c.throttle === 0) forward = Math.max(-cfg.reverseSpeed, forward - c.brake * cfg.reverseAccel * dt);
  }
  if (c.handbrake) forward = approach(forward, 0, cfg.handbrakeDecel * dt);
  if (c.throttle === 0 && c.brake === 0) forward = approach(forward, 0, cfg.rollingDrag * dt);
  if (stunned) forward = approach(forward, 0, cfg.stunDecel * dt);
  if (offRoad) forward *= Math.exp(-cfg.offRoadDrag * dt);

  // Sideways grip
  const targetGrip = (c.handbrake || slide ? cfg.handbrakeGrip : cfg.grip) * (offRoad ? cfg.offRoadGripFactor : 1) * (stunned ? cfg.stunGripFactor : 1);
  s.grip = approach(s.grip, targetGrip, (targetGrip < s.grip ? cfg.gripLossRate : cfg.gripRecoveryRate) * dt);
  const slip = Math.atan2(Math.abs(right), Math.abs(forward));
  const slideLimit = Math.max(0, slip - cfg.maxSlipAngle) * 25;
  const speedBefore = Math.hypot(forward, right);
  right *= Math.exp(-(s.grip + slideLimit) * dt);
  if (slide) {
    // The tyres mostly turn the car's path instead of slowing it down
    const speed = lerp(Math.hypot(forward, right), speedBefore, slide.speedKept);
    forward = Math.sqrt(speed * speed - right * right);
  }

  const sin = Math.sin(s.heading);
  const cos = Math.cos(s.heading);
  s.vx = forward * sin - right * cos;
  s.vz = forward * cos + right * sin;
  s.x += s.vx * dt;
  s.z += s.vz * dt;
}
