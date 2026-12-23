/** Lengths the host can choose for a room championship, in rounds. 0 is off. */
export const CUP_LENGTHS = [0, 3, 5, 10];
export const DEFAULT_CUP_LENGTH = 5;

/** Points for 1st, 2nd and so on. Cars that do not finish get none. */
export const RACE_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
/** Everyone in the team gets these, plus points for their own goals. */
export const MATCH_POINTS = { win: 8, draw: 5, loss: 3, goal: 1 };
