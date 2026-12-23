import { carConfig, type CarConfig } from './car';

/** Stands in for a track id when a room or the title screen chooses the ball game. */
export const ARENA_ID = 'stadium';
export const ARENA_NAME = 'Car Soccer';

/** Team 0 defends the goal at -Z, team 1 the one at +Z. */
export type Team = 0 | 1;
export const TEAMS = [
  { name: 'Blue', color: 0x2f7be0, css: '#2f7be0' },
  { name: 'Orange', color: 0xf0762b, css: '#f0762b' },
] as const;

/** Units are metres and seconds. */
export const arena = {
  halfWidth: 46,
  halfLength: 66,
  /** Radius of the rounded corners. */
  corner: 16,
  wallHeight: 16,
  /** Radius of the curve between the floor and the walls. It runs out over this distance next to a goal. */
  curve: 6,
  curveEnd: 8,
  ceiling: 26,
  goalHalfWidth: 13,
  goalHeight: 8.5,
  goalDepth: 9,
};

export const ballConfig = {
  radius: 2.6,
  gravity: 16,
  bounce: 0.68,
  airDrag: 0.1,
  rollingDrag: 1.6,
  maxSpeed: 72,
  /** Extra speed given to the ball on top of a plain bounce. */
  punch: 0.5,
  /** Less than 1 keeps hits lower. */
  loft: 0.48,
};

export const replayConfig = {
  /** Seconds shown before and after the goal. */
  before: 2.4,
  after: 0.2,
  /** 0.5 is half speed. */
  speed: 0.5,
  /** Extra seconds that are remembered. */
  memory: 3,
};
/** How long a replay is on the screen. */
export const REPLAY_TIME = (replayConfig.before + replayConfig.after) / replayConfig.speed;

/** The celebration is a moment on the pitch, then the replay. */
export const matchConfig = { length: 180, countdown: 3, celebration: 1.3 + REPLAY_TIME, ending: 4 };

export const padConfig = {
  /** [x, z]. Mirrored to all four quarters of the pitch. */
  big: [[36, 50], [37, 0]] as [number, number][],
  small: [[0, 30], [15, 46], [17, 14], [30, 25]] as [number, number][],
  bigAmount: 1,
  smallAmount: 0.18,
  bigReturn: 9,
  smallReturn: 4,
  bigRadius: 3.2,
  smallRadius: 2.2,
  /** Nitro in the tank at kick-off. */
  start: 0.4,
};

/** Slower and more agile than on the race tracks. */
export const arenaCar: CarConfig = {
  ...carConfig,
  topSpeed: 34,
  engineAccel: 22,
  brakeDecel: 42,
  reverseSpeed: 20,
  reverseAccel: 22,
  rollingDrag: 6,
  maxSteerAngle: 0.56,
  steerRate: 7,
  steerReturnRate: 10,
  yawResponse: 12,
  maxLateralAccel: 44,
  grip: 9,
  handbrakeGrip: 1.8,
  handbrakeYawBoost: 1.8,
  // Nitro only comes from pads
  nitro: { ...carConfig.nitro, extraAccel: 24, extraTopSpeed: 15, duration: 2.6, refillTime: Infinity, driftRefillTime: Infinity, minToStart: 0.02 },
};

/** Driving on walls. */
export const wallConfig = {
  /** Weaker than in the air, so the engine can beat it. */
  gravity: 10,
  /** Below this speed, a car falls off where the wall is steep. */
  minSpeed: 5,
  /** A surface is steep if the car's roof points up less than this. 1 is straight up, 0 is a vertical wall. */
  steep: 0.5,
  /** Tighter curves than this are too sharp to drive up. */
  minCurve: 1.5,
};

export const airConfig = {
  /** How fast a car turns its wheels back down, in radians per second. */
  levelRate: 3,
  gravity: 24,
  jumpSpeed: 10.5,
  secondJumpSpeed: 9.5,
  /** The second jump must come within this time of the first. */
  secondJumpWindow: 1.4,
  /** Speed added by a flip: a second jump while steering, accelerating or braking. */
  flipSpeed: 11,
  flipLift: 3,
  flipTime: 0.55,
  turnRate: 3.2,
  /** Nitro in the air pushes forward and up. */
  nitroForward: 14,
  nitroLift: 30,
  maxClimb: 16,
  maxSpeed: 52,
};
