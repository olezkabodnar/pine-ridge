import { arena, padConfig, type Team } from '../config/arena';

interface Point { x: number; y: number; z: number }

/**
 * Finds where a ball of radius `r` goes through the walls, corners or goals. `push` gets the direction
 * back inside and how far. Floor and ceiling are not included.
 */
export function eachWall(p: Point, r: number, push: (nx: number, ny: number, nz: number, depth: number) => void): void {
  const { halfWidth: W, halfLength: L, corner: C, goalHalfWidth: G, goalHeight: H, goalDepth: D } = arena;
  const sx = p.x < 0 ? -1 : 1;
  const sz = p.z < 0 ? -1 : 1;
  const ax = Math.abs(p.x);
  const az = Math.abs(p.z);

  if (az > L) {
    // Inside a goal
    if (ax > G - r) push(-sx, 0, 0, ax - (G - r));
    if (p.y > H - r) push(0, -1, 0, p.y - (H - r));
    if (az > L + D - r) push(0, 0, -sz, az - (L + D - r));
    return;
  }
  if (az > L - r) {
    if (ax < G && p.y < H) {
      // In the goal mouth, only the posts and the crossbar are in the way
      const dz = az - L;
      const post = Math.hypot(ax - G, dz);
      if (post < r && post > 0) push((sx * (ax - G)) / post, 0, (sz * dz) / post, r - post);
      const bar = Math.hypot(p.y - H, dz);
      if (bar < r && bar > 0) push(0, (p.y - H) / bar, (sz * dz) / bar, r - bar);
    } else push(0, 0, -sz, az - (L - r));
  }
  const cx = ax - (W - C);
  const cz = az - (L - C);
  if (cx > 0 && cz > 0) {
    const d = Math.hypot(cx, cz);
    if (d > C - r) push((-sx * cx) / d, 0, (-sz * cz) / d, d - (C - r));
  } else if (ax > W - r) push(-sx, 0, 0, ax - (W - r));
}

/** The wall next to a point: how far away it is, the way back inside, and the radius of the curve at its foot. */
export interface Curve { away: number; nx: number; nz: number; radius: number }

/** Null in front of and inside the goals. */
export function curveAt(p: Point): Curve | null {
  const { halfWidth: W, halfLength: L, corner: C, goalHalfWidth: G, goalHeight: H, curve, curveEnd } = arena;
  const sx = p.x < 0 ? -1 : 1;
  const sz = p.z < 0 ? -1 : 1;
  const ax = Math.abs(p.x);
  const az = Math.abs(p.z);
  if (ax < G && p.y < H) return null;
  const cx = ax - (W - C);
  const cz = az - (L - C);
  if (cx > 0 && cz > 0) {
    const d = Math.hypot(cx, cz);
    return { away: C - d, nx: (-sx * cx) / d, nz: (-sz * cz) / d, radius: curve };
  }
  if (W - ax < L - az) return { away: W - ax, nx: -sx, nz: 0, radius: curve };
  return { away: L - az, nx: 0, nz: -sz, radius: curve * Math.min(1, Math.max(0, (ax - G) / curveEnd)) };
}

export interface Surface { distance: number; up: Point }

const FLOOR: Point = { x: 0, y: 1, z: 0 };

/** The floor, curve or wall closest to a point. `distance` is negative behind it. Nothing can drive above the glass. */
export function surfaceAt(p: Point): Surface {
  const wall = p.y > arena.wallHeight ? null : curveAt(p);
  if (!wall) return { distance: p.y, up: FLOOR };
  const { away, nx, nz, radius } = wall;
  if (away < radius && p.y < radius) {
    const [a, b] = [radius - away, radius - p.y];
    const d = Math.hypot(a, b);
    return { distance: radius - d, up: { x: (nx * a) / d, y: b / d, z: (nz * a) / d } };
  }
  return away < p.y ? { distance: away, up: { x: nx, y: 0, z: nz } } : { distance: p.y, up: FLOOR };
}

/** The team that scores with the ball here, or null. The whole ball must be over the line. */
export function scoringTeam(ball: Point, radius: number): Team | null {
  if (Math.abs(ball.z) < arena.halfLength + radius) return null;
  return ball.z > 0 ? 0 : 1;
}

const SPOTS = [[0, 40], [16, 46], [-16, 46], [7, 56], [-7, 56], [24, 56], [-24, 56], [0, 60]];

/** Starting place at kick-off. `index` counts within the team. */
export function kickoffPlace(team: Team, index: number): { x: number; z: number; heading: number } {
  const [x, z] = SPOTS[index % SPOTS.length];
  return team === 0 ? { x, z: -z, heading: 0 } : { x: -x, z, heading: Math.PI };
}

export interface Pad { x: number; z: number; big: boolean; returnsIn: number }

export function createPads(): Pad[] {
  const mirrored = (places: [number, number][], big: boolean) => {
    const spots = places.flatMap(([x, z]) => [[x, z], [-x, z], [x, -z], [-x, -z]]);
    const unique = new Map(spots.map(([x, z]) => [`${x + 0},${z + 0}`, { x: x + 0, z: z + 0, big, returnsIn: 0 }]));
    return [...unique.values()];
  };
  return [...mirrored(padConfig.big, true), ...mirrored(padConfig.small, false)];
}
