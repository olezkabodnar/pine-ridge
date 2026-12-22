import type { CarConfig } from '../config/car';
import { damageConfig as cfg } from '../config/damage';
import { clamp } from '../core/math';

export const ZONES = ['front', 'rear', 'left', 'right'] as const;
export type Zone = (typeof ZONES)[number];
/** 0 is intact, 1 is wrecked. Plain data, like CarState. */
export type Damage = Readonly<Record<Zone, number>>;

export const noDamage = (): Damage => ({ front: 0, rear: 0, left: 0, right: 0 });

/**
 * Adds one impact. `forward` and `right` give the direction from the car to what it hit.
 * Returns the same object when the hit was too light to matter.
 */
export function addImpact(damage: Damage, impact: number, forward: number, right: number): Damage {
  const amount = clamp((impact - cfg.freeImpact) / cfg.wreckImpact, 0, cfg.maxPerHit);
  if (amount === 0) return damage;
  const total = Math.abs(forward) + Math.abs(right);
  const hurt = (value: number, share: number) => Math.min(1, value + (amount * Math.max(0, share)) / total);
  return {
    front: hurt(damage.front, forward),
    rear: hurt(damage.rear, -forward),
    left: hurt(damage.left, -right),
    right: hurt(damage.right, right),
  };
}

export const isDamaged = (d: Damage) => ZONES.some((zone) => d[zone] > 0);

/** Mends every zone by `amount`. */
export function repair(d: Damage, amount: number): Damage {
  const mend = (value: number) => Math.max(0, value - amount);
  return { front: mend(d.front), rear: mend(d.rear), left: mend(d.left), right: mend(d.right) };
}

/** Handling values for a damaged car. */
export function damagedConfig(car: CarConfig, d: Damage): CarConfig {
  const sides = (d.left + d.right) / 2;
  return {
    ...car,
    engineAccel: car.engineAccel * (1 - d.front * cfg.frontPowerLoss),
    topSpeed: car.topSpeed * (1 - d.front * cfg.frontTopSpeedLoss),
    maxLateralAccel: car.maxLateralAccel * (1 - sides * cfg.sideCorneringLoss),
    grip: car.grip * (1 - d.rear * cfg.rearGripLoss),
  };
}
