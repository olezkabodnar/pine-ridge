/** Handling values. Units are metres, seconds and radians. */
export const carConfig = {
  topSpeed: 62,
  engineAccel: 12,
  brakeDecel: 24,
  reverseSpeed: 12,
  reverseAccel: 8,
  rollingDrag: 1.5,

  wheelBase: 2.64,
  maxSteerAngle: 0.5,
  /** How fast the steering moves towards the key being held, and back to centre. */
  steerRate: 3.6,
  steerReturnRate: 6,
  yawResponse: 8,
  /** Cornering limit. Higher means tighter turns at speed. */
  maxLateralAccel: 23,

  /** How quickly sideways sliding is cancelled. Lower means more drift. */
  grip: 7.5,
  handbrakeGrip: 2,
  gripLossRate: 30,
  gripRecoveryRate: 6,
  handbrakeYawBoost: 1.45,
  handbrakeDecel: 5,
  /** Sliding past this angle is damped hard, which prevents spins. */
  maxSlipAngle: 0.42,

  /** While spinning after being hit by an item. */
  stunGripFactor: 0.25,
  stunDecel: 11,

  /** While the engine is weak after an EMP: share of top speed left, and how fast the car slows down to it. */
  empTopSpeed: 0.5,
  empDecel: 8,

  offRoadGripFactor: 0.6,
  offRoadDrag: 0.55,

  nitro: {
    extraAccel: 10,
    extraTopSpeed: 14,
    /** Seconds a full tank lasts, and seconds to refill it when driving normally or drifting. */
    duration: 3,
    refillTime: 30,
    driftRefillTime: 6,
    /** The tank must be at least this full to start a boost. */
    minToStart: 0.15,
    /** Sideways speed that counts as drifting. */
    driftSpeed: 4,
  },

  halfWidth: 1,
  halfLength: 2.15,
};

export type CarConfig = typeof carConfig;
