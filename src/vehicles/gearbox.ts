import { clamp } from '../core/math';

/** Top speed of each gear in m/s. Only for sound and the dashboard; it does not affect handling. */
const GEAR_TOPS = [13, 23, 34, 46, 64];

/** `rpm` runs from 0 (idle) to 1 (redline). Gear -1 is reverse. */
export function gearbox(forwardSpeed: number): { gear: number; rpm: number } {
  const speed = Math.abs(forwardSpeed);
  if (forwardSpeed < -0.5) return { gear: -1, rpm: clamp(speed / GEAR_TOPS[0], 0, 1) };
  let index = GEAR_TOPS.findIndex((top) => speed < top);
  if (index < 0) index = GEAR_TOPS.length - 1;
  return { gear: index + 1, rpm: clamp(speed / GEAR_TOPS[index], 0, 1) };
}
