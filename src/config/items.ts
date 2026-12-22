export const ITEM_KINDS = ['nitro', 'shield', 'oil', 'rocket', 'triple', 'mine', 'emp', 'repair', 'ghost'] as const;
export type ItemKind = (typeof ITEM_KINDS)[number];
/** What can be in a slot. Using a `triple` leaves a `rocket2`, and using that leaves a `rocket`. */
export type HeldItem = ItemKind | 'rocket2';

/** Yellow gives one item, blue fills every empty slot, red gives a strong item or blows up. */
export const BOX_KINDS = ['yellow', 'blue', 'red'] as const;
export type BoxKind = (typeof BOX_KINDS)[number];

/** Metres right of the centre line, and metres further along than the start of the row. */
type BoxPlace = [right: number, along: number, kind?: BoxKind];
type Odds = Partial<Record<ItemKind, number>>;

const line: BoxPlace[] = [[-4.8, 0], [-1.6, 0], [1.6, 0], [4.8, 0]];
const zigzag: BoxPlace[] = [[-4.8, 0], [-1.6, 9], [1.6, 0], [4.8, 9]];
/** Nothing in the middle: go left or right. */
const edges: BoxPlace[] = [[-5, 0], [-5, 10], [5, 0], [5, 10]];
/** The blue box is off the road, next to the rail. */
const blueRight: BoxPlace[] = [[-4.8, 0], [-1.6, 0], [1.6, 0], [8.6, 0, 'blue']];
const blueLeft: BoxPlace[] = [[4.8, 0], [1.6, 0], [-1.6, 0], [-8.6, 0, 'blue']];
const redRight: BoxPlace[] = [[-5, 0], [-1.8, 0], [5, 0], [1.6, 6, 'red']];
const redLeft: BoxPlace[] = [[5, 0], [1.8, 0], [-5, 0], [-1.6, 6, 'red']];

/** Units are metres and seconds. */
export const itemConfig = {
  /** Rows of boxes, spread evenly around the lap. */
  rows: [line, blueRight, zigzag, redRight, edges, blueLeft, redLeft],
  /** No boxes this close to the start line, before or after it. */
  startGap: { after: 190, before: 130 },
  /** How many items a car can hold. Each slot has its own key, set in Keyboard.ts. */
  slots: 2,
  boxRadius: 2.2,
  boxReturn: 4,

  /** Chance of each item for the leader and for the last car. Cars between them get a mix. */
  odds: {
    leader: { nitro: 12, shield: 22, oil: 22, mine: 20, repair: 14, ghost: 6, emp: 4 } as Odds,
    last: { nitro: 22, shield: 8, oil: 5, mine: 5, repair: 5, ghost: 6, emp: 12, rocket: 22, triple: 15 } as Odds,
  },
  /** The same for red boxes that do not blow up. */
  redOdds: {
    leader: { shield: 30, ghost: 30, mine: 25, emp: 15 } as Odds,
    last: { triple: 40, emp: 25, rocket: 20, ghost: 15 } as Odds,
  },
  redBlastChance: 0.25,

  shieldTime: 8,
  ghostTime: 5,

  oilRadius: 2.3,
  mineRadius: 2.1,
  dropDistance: 4,
  oilLife: 40,
  mineLife: 60,
  /** The car that dropped oil or a mine is safe from it for this long. */
  armTime: 1.5,

  rocketSpeed: 95,
  rocketLife: 6,

  empRadius: 40,
  empTime: 3,

  /** Seconds of spinning. */
  stun: { oil: 1.1, rocket: 1.5, mine: 1.7, blast: 1.3, emp: 0 },
  /** Damage, as an impact at this speed in m/s. */
  impact: { oil: 0, rocket: 12, mine: 16, blast: 8, emp: 0 },
  /** Safe time after a spin, so nobody is hit over and over. */
  recovery: 1.5,
};
