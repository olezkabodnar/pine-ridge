import { clamp, angleDelta } from '../src/core/math';
import { localVelocity, type Controls } from '../src/physics/carPhysics';
import type { CarSimulation } from '../src/race/Simulation';

/** Simple driver that follows the centre line and brakes for corners. */
export function autopilot(sim: CarSimulation): Controls {
  const { car, path, projection } = sim;
  const speed = localVelocity(car).forward;
  const target = path.at(projection.index + Math.round((6 + speed * 0.35) / path.spacing));
  const error = angleDelta(car.heading, Math.atan2(target.x - car.x, target.z - car.z));

  let limit = Infinity;
  for (let d = 0; d < 120; d += path.spacing) {
    const k = Math.abs(path.at(projection.index + Math.round(d / path.spacing)).curvature);
    limit = Math.min(limit, Math.sqrt(17 / Math.max(k, 0.001) + 2 * 16 * d));
  }
  return {
    throttle: speed < limit ? 1 : 0,
    brake: speed > limit + 1 ? 1 : 0,
    steer: clamp(-error * 4, -1, 1),
    handbrake: false,
    nitro: false,
  };
}
