import { BoxGeometry, CylinderGeometry, type BufferGeometry } from 'three';
import type { SpoilerId, WheelId } from '../config/garage';
import { merge, paint } from '../core/geometry';
import { box, mirrored } from './shapes';

export const WHEEL_RADIUS = 0.36;
const WIDTH = 0.28;

const disc = (radius: number, width: number, color: number, sides = 18) =>
  paint(new CylinderGeometry(radius, radius, width, sides).rotateZ(Math.PI / 2), color);
const spokes = (count: number, thickness: number, color: number) =>
  Array.from({ length: count }, (_, i) => paint(new BoxGeometry(WIDTH + 0.03, 0.46, thickness).rotateX((i / count) * Math.PI), color));

const RUBBER = 0x222327;
const wheels: Record<WheelId, () => BufferGeometry[]> = {
  spoke: () => [disc(WHEEL_RADIUS, WIDTH, RUBBER), disc(0.25, WIDTH + 0.01, 0x4a4d54, 14), disc(0.06, WIDTH + 0.05, 0xc7392f, 6), ...spokes(5, 0.055, 0xd6d8da)],
  mesh: () => [disc(WHEEL_RADIUS, WIDTH, RUBBER), disc(0.27, WIDTH + 0.01, 0x8a6a22, 16), disc(0.235, WIDTH + 0.02, 0x2b2a28, 16), disc(0.07, WIDTH + 0.05, 0xe8dcb8, 8), ...spokes(9, 0.03, 0xe2b544)],
  disc: () => [disc(WHEEL_RADIUS, WIDTH, RUBBER), disc(0.29, WIDTH + 0.02, 0xdfe2e4, 20), disc(0.2, WIDTH + 0.03, 0xb9bec3, 20), disc(0.07, WIDTH + 0.05, 0x2b2d33, 8), ...[0, 1].map((i) => paint(new BoxGeometry(WIDTH + 0.04, 0.3, 0.04).rotateX((i * Math.PI) / 2 + 0.4), 0x55595f))],
  offroad: () => [
    disc(WHEEL_RADIUS - 0.03, WIDTH + 0.03, 0x1d1e21), disc(0.2, WIDTH + 0.05, 0xe7e3d6, 8), disc(0.08, WIDTH + 0.08, 0x2b2d33, 6),
    ...Array.from({ length: 14 }, (_, i) => paint(new BoxGeometry(WIDTH + 0.06, 0.06, 0.09).translate(0, WHEEL_RADIUS - 0.03, 0).rotateX((i / 14) * Math.PI * 2), 0x2a2b2f)),
  ],
};

export const wheelGeometry = (id: WheelId): BufferGeometry => merge(wheels[id]());

/** A spoiler standing at height `y`. Null if there is none. */
export function spoilerGeometry(id: SpoilerId, { y, z, rise }: { y: number; z: number; rise: number }, color: number, dark: number): { painted: BufferGeometry[]; trim: BufferGeometry[] } | null {
  const blade = (width: number, depth: number, height: number, tilt: number) => paint(new BoxGeometry(width, 0.05, depth).rotateX(tilt).translate(0, height, z), color);
  if (id === 'none') return null;
  if (id === 'lip') return { painted: [blade(1.46, 0.34, y + 0.07, 0.38)], trim: [box(1.3, 0.08, 0.14, 0, y + 0.03, z + 0.02, dark)] };
  if (id === 'wing') {
    const top = y + 0.35 * rise;
    return {
      painted: [blade(1.62, 0.36, top, 0.14), ...mirrored((s) => box(0.04, 0.2, 0.42, s * 0.82, top - 0.03, z, color))],
      trim: mirrored((s) => box(0.05, 0.36 * rise, 0.16, s * 0.55, y + 0.17 * rise, z + 0.04, dark)),
    };
  }
  const top = y + 0.62 * rise;
  return {
    painted: [blade(1.84, 0.42, top, 0.2), ...mirrored((s) => box(0.04, 0.32, 0.54, s * 0.93, top - 0.05, z, color))],
    trim: [
      paint(new BoxGeometry(1.8, 0.04, 0.2).rotateX(0.3).translate(0, top - 0.14, z + 0.06), dark),
      ...mirrored((s) => box(0.05, 0.64 * rise, 0.22, s * 0.42, y + 0.3 * rise, z + 0.05, dark)),
    ],
  };
}
