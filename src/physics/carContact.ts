import type { CarState } from './carPhysics';

type Body = Pick<CarState, 'x' | 'z' | 'heading' | 'vx' | 'vz'>;

/** Each car is treated as two circles, one over each axle. */
const RADIUS = 1;
const AXLE = 1.15;
const REACH = 2 * (RADIUS + AXLE);

/**
 * Pushes `car` away from `other`. Only moves `car`: the other player's game does the same for theirs.
 * Returns the speed of the bump, or 0.
 */
export function bumpCars(car: CarState, other: Body): number {
  if (Math.hypot(car.x - other.x, car.z - other.z) > REACH) return 0;
  let bump = 0;
  for (const a of [-AXLE, AXLE]) {
    for (const b of [-AXLE, AXLE]) {
      const dx = car.x + Math.sin(car.heading) * a - other.x - Math.sin(other.heading) * b;
      const dz = car.z + Math.cos(car.heading) * a - other.z - Math.cos(other.heading) * b;
      const distance = Math.hypot(dx, dz);
      const overlap = 2 * RADIUS - distance;
      if (overlap <= 0 || distance < 0.001) continue;
      const nx = dx / distance;
      const nz = dz / distance;
      car.x += nx * overlap * 0.5;
      car.z += nz * overlap * 0.5;
      const closing = (other.vx - car.vx) * nx + (other.vz - car.vz) * nz;
      if (closing <= 0) continue;
      car.vx += nx * closing * 0.6;
      car.vz += nz * closing * 0.6;
      bump = Math.max(bump, closing);
    }
  }
  return bump;
}
