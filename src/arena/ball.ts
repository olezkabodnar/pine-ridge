import { arena, ballConfig as cfg } from '../config/arena';
import { carConfig } from '../config/car';
import { clamp } from '../core/math';
import type { CarState } from '../physics/carPhysics';
import { eachWall } from './geometry';

export interface Ball { x: number; y: number; z: number; vx: number; vy: number; vz: number }

/** Height of the car body that hits the ball. */
const CAR_HEIGHT = 1.3;

export const createBall = (): Ball => ({ x: 0, y: cfg.radius, z: 0, vx: 0, vy: 0, vz: 0 });

/** Advances the ball by one step. Returns the speed of the hardest bounce. */
export function stepBall(b: Ball, dt: number): number {
  b.vy -= cfg.gravity * dt;
  const drag = Math.exp(-cfg.airDrag * dt);
  b.vx *= drag;
  b.vy *= drag;
  b.vz *= drag;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;
  return keepInside(b, dt);
}

function keepInside(b: Ball, dt: number): number {
  let hardest = 0;
  const bounce = (nx: number, ny: number, nz: number, depth: number) => {
    b.x += nx * depth;
    b.y += ny * depth;
    b.z += nz * depth;
    const into = -(b.vx * nx + b.vy * ny + b.vz * nz);
    if (into <= 0) return;
    hardest = Math.max(hardest, into);
    // Tiny bounces stop, so the ball comes to rest
    const back = into * (into < 1.2 ? 1 : 1 + cfg.bounce);
    b.vx += nx * back;
    b.vy += ny * back;
    b.vz += nz * back;
  };
  eachWall(b, cfg.radius, bounce);
  if (b.y > arena.ceiling - cfg.radius) bounce(0, -1, 0, b.y - (arena.ceiling - cfg.radius));
  if (b.y <= cfg.radius) {
    bounce(0, 1, 0, cfg.radius - b.y);
    const speed = Math.hypot(b.vx, b.vz);
    const slower = speed > 0 ? Math.max(0, speed - cfg.rollingDrag * dt) / speed : 0;
    b.vx *= slower;
    b.vz *= slower;
  }
  return hardest;
}

/** Lets a car hit the ball. Returns the speed of the hit, or null if they do not touch. */
export function hitBall(b: Ball, car: CarState): number | null {
  const sin = Math.sin(car.heading);
  const cos = Math.cos(car.heading);
  const [dx, dz] = [b.x - car.x, b.z - car.z];
  // Closest point of the car's box to the ball
  const along = clamp(dx * sin + dz * cos, -carConfig.halfLength, carConfig.halfLength);
  const across = clamp(dx * cos - dz * sin, -carConfig.halfWidth, carConfig.halfWidth);
  const px = car.x + sin * along + cos * across;
  const pz = car.z + cos * along - sin * across;
  const py = clamp(b.y, car.y, car.y + CAR_HEIGHT);
  let [nx, ny, nz] = [b.x - px, b.y - py, b.z - pz];
  const distance = Math.hypot(nx, ny, nz);
  if (distance >= cfg.radius) return null;
  if (distance < 0.001) [nx, ny, nz] = [0, 1, 0];
  else [nx, ny, nz] = [nx / distance, ny / distance, nz / distance];

  const overlap = cfg.radius - distance;
  b.x += nx * overlap;
  b.y += ny * overlap;
  b.z += nz * overlap;
  const closing = (car.vx - b.vx) * nx + (car.vy - b.vy) * ny + (car.vz - b.vz) * nz;
  if (closing > 0) {
    const flat = Math.hypot(nx, ny * cfg.loft, nz) || 1;
    const force = closing * (1 + cfg.punch);
    b.vx += (nx / flat) * force;
    b.vy += ((ny * cfg.loft) / flat) * force;
    b.vz += (nz / flat) * force;
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    if (speed > cfg.maxSpeed) for (const k of ['vx', 'vy', 'vz'] as const) b[k] *= cfg.maxSpeed / speed;
    car.vx -= nx * closing * 0.2;
    car.vz -= nz * closing * 0.2;
  }

  // If a wall or the floor holds the ball back, the car gives way instead
  const before = { x: b.x, y: b.y, z: b.z };
  keepInside(b, 0);
  car.x += b.x - before.x;
  car.z += b.z - before.z;
  if (b.y > before.y && ny < -0.5) {
    car.y += b.y - before.y;
    car.vy = Math.max(car.vy, 0);
  }
  return Math.max(0, closing);
}
