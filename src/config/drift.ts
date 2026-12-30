import { carConfig, type CarConfig } from './car';

/** The car in drift mode: a tap of the handbrake breaks the rear loose, and the throttle keeps it sliding. */
export const driftCar: CarConfig = {
  ...carConfig,
  handbrakeGrip: 2,
  handbrakeYawBoost: 1.7,
  maxSlipAngle: 0.8,
  slide: { holdAngle: 0.25, minSpeed: 10, yawBoost: 1.35, speedKept: 0.75 },
};

export const driftScoring = {
  /** Slides below this angle (radians) or speed do not count. */
  minAngle: 0.27,
  minSpeed: 10,
  /** Points for each metre of new road at `fullAngle`. Smaller angles give less, larger ones no more. */
  perMetre: 10,
  fullAngle: 0.7,
  /** The multiplier goes up by one each time the chain has gained this many points. */
  multiplierStep: 300,
  maxMultiplier: 5,
  /** Seconds without sliding before the chain ends and is banked. */
  grace: 1.2,
  /** Impacts harder than this lose the chain. */
  crash: 1.5,
};
