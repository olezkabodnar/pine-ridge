export const ITEM_KINDS = ['nitro', 'shield', 'oil', 'rocket'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];

/** Units are metres and seconds. */
export const itemConfig = {
  /** Rows of boxes: distance from the start line, and places across the road. */
  rows: [230, 610, 1010, 1390],
  lanes: [-4.8, -1.6, 1.6, 4.8],
  /** How many items a car can hold. Each slot has its own key, set in Keyboard.ts. */
  slots: 2,
  boxRadius: 2.2,
  boxReturn: 4,

  /** Chance of each item for the leader and for the last car. Cars between them get a mix. */
  leaderOdds: { nitro: 20, shield: 35, oil: 45, rocket: 0 },
  lastOdds: { nitro: 35, shield: 15, oil: 10, rocket: 40 },

  shieldTime: 8,

  oilRadius: 2.3,
  oilDropDistance: 4,
  oilLife: 40,
  /** The car that dropped it is safe for this long. */
  oilArmTime: 1.5,

  rocketSpeed: 95,
  rocketLife: 6,
  /** Counts as an impact from behind at this speed. */
  rocketImpact: 12,

  oilStun: 1.1,
  rocketStun: 1.5,
  /** Safe time after a spin, so nobody is hit over and over. */
  recovery: 1.5,
};
