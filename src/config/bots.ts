export const BOT_LEVELS = ['easy', 'normal', 'hard'] as const;
export type BotLevel = (typeof BOT_LEVELS)[number];

export const BOT_NAMES = ['Diesel', 'Piston', 'Clutch', 'Turbo', 'Gizmo', 'Axle', 'Sparky'];
export const MAX_BOTS = BOT_NAMES.length;
/** For the "Play with bots" button. */
export const QUICK_BOTS = { count: 3, level: 'normal' as BotLevel };

export interface BotSkill {
  race: {
    /** Share of the car's cornering limit it dares to use, and of its top speed. */
    cornering: number;
    topSpeed: number;
    /** Uses nitro on straights once the tank is this full. Above 1 is never. */
    nitroFrom: number;
    /** Shortest and longest wait before using an item, in seconds. */
    itemDelay: [number, number];
    /** Steers around oil and mines. */
    avoidsTraps: boolean;
  };
  soccer: {
    /** Seconds between two looks at the ball. */
    reaction: number;
    topSpeed: number;
    /** How far its shots wander off target, in radians. */
    aimError: number;
    /** Slows down when it would miss the ball otherwise. */
    brakes: boolean;
    nitro: boolean;
    jumps: boolean;
  };
}

export const botSkills: Record<BotLevel, BotSkill> = {
  easy: {
    race: { cornering: 0.55, topSpeed: 0.76, nitroFrom: 2, itemDelay: [4, 9], avoidsTraps: false },
    soccer: { reaction: 0.6, topSpeed: 0.55, aimError: 0.6, brakes: false, nitro: false, jumps: false },
  },
  normal: {
    race: { cornering: 0.68, topSpeed: 0.91, nitroFrom: 0.9, itemDelay: [2, 5], avoidsTraps: true },
    soccer: { reaction: 0.25, topSpeed: 0.8, aimError: 0.2, brakes: false, nitro: true, jumps: true },
  },
  hard: {
    race: { cornering: 0.82, topSpeed: 1, nitroFrom: 0.35, itemDelay: [0.5, 2], avoidsTraps: true },
    soccer: { reaction: 0, topSpeed: 1, aimError: 0, brakes: true, nitro: true, jumps: true },
  },
};
