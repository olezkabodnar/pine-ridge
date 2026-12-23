import { angleDelta } from '../core/math';
import type { CarState } from './carPhysics';

export interface Vec { x: number; y: number; z: number }
type Up = Pick<CarState, 'upX' | 'upY' | 'upZ'>;

/*
 * A car's `heading` is measured as if it stood on flat ground. Tipping the car over from there, the shortest
 * way until its roof points along `up`, gives its real direction. This works for every slope up to a vertical wall.
 */

/** From flat ground to the surface the car stands on. */
export function tilt({ upX, upY, upZ }: Up, x: number, z: number): Vec {
  const dot = upX * x + upZ * z;
  return { x: x - (upX * dot) / (1 + upY), y: -dot, z: z - (upZ * dot) / (1 + upY) };
}

/** The reverse of `tilt`, for a direction along the surface. */
export function flatten({ upX, upY, upZ }: Up, v: Vec): { x: number; z: number } {
  return { x: v.x - (upX * v.y) / (1 + upY), z: v.z - (upZ * v.y) / (1 + upY) };
}

export const forwardOf = (s: Up & Pick<CarState, 'heading'>): Vec => tilt(s, Math.sin(s.heading), Math.cos(s.heading));
export const rightOf = (s: Up & Pick<CarState, 'heading'>): Vec => tilt(s, -Math.cos(s.heading), Math.sin(s.heading));

/** Tips the car over to a new `up`, keeping its direction along the surface. */
export function tipOver(s: CarState, up: Vec, withVelocity: boolean): void {
  if (up.x === s.upX && up.y === s.upY && up.z === s.upZ) return;
  const from = { x: s.upX, y: s.upY, z: s.upZ };
  const k = { x: from.y * up.z - from.z * up.y, y: from.z * up.x - from.x * up.z, z: from.x * up.y - from.y * up.x };
  const cos = from.x * up.x + from.y * up.y + from.z * up.z;
  const turn = (v: Vec): Vec => {
    const dot = (k.x * v.x + k.y * v.y + k.z * v.z) / (1 + Math.max(cos, -0.99));
    return {
      x: v.x * cos + k.y * v.z - k.z * v.y + k.x * dot,
      y: v.y * cos + k.z * v.x - k.x * v.z + k.y * dot,
      z: v.z * cos + k.x * v.y - k.y * v.x + k.z * dot,
    };
  };
  const forward = turn(forwardOf(s));
  if (withVelocity) {
    const v = turn({ x: s.vx, y: s.vy, z: s.vz });
    [s.vx, s.vy, s.vz] = [v.x, v.y, v.z];
  }
  [s.upX, s.upY, s.upZ] = [up.x, up.y, up.z];
  const flat = flatten(s, forward);
  s.heading += angleDelta(s.heading, Math.atan2(flat.x, flat.z));
}
