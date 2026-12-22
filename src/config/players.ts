/** One colour per seat in a room. The first is also the solo car. */
export const PLAYER_COLORS = [0xe0662b, 0x2f6fd0, 0xe9b93a, 0x3a9a5c, 0x8a4fc0, 0xeeeae0, 0xe0629a, 0x3b3f48];
export const MAX_PLAYERS = PLAYER_COLORS.length;
export const RACE_LAPS = 3;
export const MAX_NAME_LENGTH = 14;

export const toCss = (color: number) => `#${color.toString(16).padStart(6, '0')}`;
export const cssColor = (slot: number) => toCss(PLAYER_COLORS[slot]);
