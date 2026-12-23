import type { CarState } from './carPhysics';
import { forwardOf } from './tilt';

type Body = Pick<CarState, 'x' | 'y' | 'z' | 'heading' | 'vx' | 'vy' | 'vz' | 'upX' | 'upY' | 'upZ'>;

/** Each car is treated as two balls, one over each axle. */
const RADIUS = 1;
const AXLE = 1.15;
const REACH = 2 * (RADIUS + AXLE);

/**
 * Pushes `car` away from `other`. Only moves `car`: the other player's game does the same for theirs.
 * Returns the speed of the bump, or 0.
 */
export function bumpCars(car: Body & Pick<CarState, 'air'>, other: Body): number {
  if (Math.hypot(car.x - other.x, car.z - other.z) > REACH || Math.abs(car.y - other.y) > REACH) return 0;
  let bump = 0;
  const [f, g] = [forwardOf(car), forwardOf(other)];
  for (const a of [-AXLE, AXLE]) {
    for (const b of [-AXLE, AXLE]) {
      let dx = car.x + f.x * a + car.upX - other.x - g.x * b - other.upX;
      let dy = car.y + f.y * a + car.upY - other.y - g.y * b - other.upY;
      let dz = car.z + f.z * a + car.upZ - other.z - g.z * b - other.upZ;
      const distance = Math.hypot(dx, dy, dz);
      const overlap = 2 * RADIUS - distance;
      if (overlap <= 0) continue;
      if (!car.air) {
        // Wheels on the ground: only pushed along it
        const off = dx * car.upX + dy * car.upY + dz * car.upZ;
        dx -= off * car.upX;
        dy -= off * car.upY;
        dz -= off * car.upZ;
      }
      const length = Math.hypot(dx, dy, dz);
      if (length < 0.001) continue;
      const [nx, ny, nz] = [dx / length, dy / length, dz / length];
      car.x += nx * overlap * 0.5;
      car.y += ny * overlap * 0.5;
      car.z += nz * overlap * 0.5;
      const closing = (other.vx - car.vx) * nx + (other.vy - car.vy) * ny + (other.vz - car.vz) * nz;
      if (closing <= 0) continue;
      car.vx += nx * closing * 0.6;
      car.vy += ny * closing * 0.6;
      car.vz += nz * closing * 0.6;
      bump = Math.max(bump, closing);
    }
  }
  return bump;
}
