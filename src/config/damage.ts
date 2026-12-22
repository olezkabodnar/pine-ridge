/** Damage values. Each zone of the car goes from 0 (intact) to 1 (wrecked). */
export const damageConfig = {
  /** Impacts slower than this (m/s) do no damage. */
  freeImpact: 3,
  /** Extra impact speed, in m/s, that would wreck a zone in one hit. */
  wreckImpact: 38,
  maxPerHit: 0.6,

  /** Share of performance lost when a zone is wrecked. */
  frontPowerLoss: 0.25,
  frontTopSpeedLoss: 0.12,
  sideCorneringLoss: 0.15,
  rearGripLoss: 0.25,

  /** Damage removed from every zone per second in the pit box. */
  repairRate: 0.4,

  /** Front damage at which the engine starts to smoke. */
  smokeFrom: 0.45,
  /** Zone damage at which each part falls off. */
  partLoss: { wing: 0.5, bumper: 0.6, mirror: 0.4 },
};
