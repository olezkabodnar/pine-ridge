import { angleDelta, clamp } from '../core/math';
import type { TrackProjection } from '../tracks/TrackPath';
import type { CarState } from './carPhysics';

const BOUNCE = 0.25;

/** Keeps the car between the barriers. Returns the impact speed, or 0 if nothing was hit. */
export function collideWithBarriers(s: CarState, p: TrackProjection, limit: number): number {
  const overshoot = Math.abs(p.lateral) - limit;
  if (overshoot <= 0) return 0;

  // Unit vector from the centre line towards the barrier that was hit.
  const side = Math.sign(p.lateral);
  const nx = -p.tz * side;
  const nz = p.tx * side;
  s.x -= nx * overshoot;
  s.z -= nz * overshoot;

  const impact = s.vx * nx + s.vz * nz;
  if (impact <= 0) return 0;

  // Bounce off the wall, and lose some speed along it.
  let along = s.vx * p.tx + s.vz * p.tz;
  along *= 1 - clamp(impact * 0.02, 0.002, 0.4);
  s.vx = p.tx * along - nx * impact * BOUNCE;
  s.vz = p.tz * along - nz * impact * BOUNCE;

  // Turn the nose along the wall, so glancing hits do not stop the car.
  if (Math.abs(along) > 3) {
    const dir = Math.sign(along);
    const facing = Math.atan2(p.tx * dir, p.tz * dir);
    const delta = angleDelta(s.heading, facing);
    if (Math.abs(delta) < Math.PI / 2) s.heading += delta * clamp(impact * 0.03, 0, 0.3);
  }
  return impact;
}
