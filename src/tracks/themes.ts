import type { ThemeName } from '../config/track';

/** Colours, light and landscape of a map. */
export interface Theme {
  sky: { top: number; middle: number; horizon: number; sun: number; stars: number; aurora: number };
  fog: { near: number; far: number };
  sun: { color: number; intensity: number; direction: [number, number, number] };
  ambient: { sky: number; ground: number; intensity: number };
  /** Cars switch their headlights on. */
  night: boolean;
  road: {
    asphalt: number; lane: [number, number]; verge: [number, number]; line: number; curb: [number, number];
    rail: number; railAccent: number;
    /** Colours for glowing rails that light up the road edge. */
    glow?: [number, number];
  };
  land: {
    low: number; high: number; rock: number; peak: number;
    /** Heights between which the ground turns to `peak`. */
    peakLine: [number, number];
    /** Size of the hills close by and the mountains far away. 0 is flat. */
    hills: number; mountains: number;
  };
}

export const THEMES: Record<ThemeName, Theme> = {
  forest: {
    sky: { top: 0x3f86b8, middle: 0x9cc9d6, horizon: 0xf3cfa6, sun: 0xffcc80, stars: 0, aurora: 0 },
    fog: { near: 180, far: 1000 },
    sun: { color: 0xffdfb0, intensity: 3.4, direction: [-0.62, 0.55, 0.42] },
    ambient: { sky: 0xbfdcf0, ground: 0x6b7048, intensity: 1.7 },
    night: false,
    road: {
      asphalt: 0x4b4d55, lane: [0x5a5c63, 0x565860], verge: [0x7d9a45, 0x718d3e], line: 0xe9e6dc, curb: [0xc7392f, 0xe9e6dc],
      rail: 0xc9cdd0, railAccent: 0xd8493a,
    },
    land: { low: 0x7a9443, high: 0xa39a52, rock: 0x8d8478, peak: 0xe9e7e2, peakLine: [98, 116], hills: 1, mountains: 1 },
  },
  city: {
    sky: { top: 0x060818, middle: 0x141a42, horizon: 0x4a2a6b, sun: 0xcfdcff, stars: 1, aurora: 0 },
    fog: { near: 120, far: 760 },
    sun: { color: 0xb9c8ff, intensity: 1.5, direction: [-0.5, 0.62, 0.6] },
    ambient: { sky: 0xa3acdf, ground: 0x7a5a8c, intensity: 2.6 },
    night: true,
    road: {
      asphalt: 0x4a4c5c, lane: [0x55576a, 0x515366], verge: [0x565a70, 0x4e5268], line: 0xf2f4ff, curb: [0xe0338c, 0xe9ecff],
      rail: 0x8f96b8, railAccent: 0x8f96b8, glow: [0x22d8ff, 0xff2f9e],
    },
    land: { low: 0x2c3048, high: 0x2c3048, rock: 0x2c3048, peak: 0x2c3048, peakLine: [900, 901], hills: 0, mountains: 0 },
  },
  snow: {
    sky: { top: 0x1d2a66, middle: 0x6678bd, horizon: 0xf4bcae, sun: 0xffc0a0, stars: 0.6, aurora: 1 },
    fog: { near: 130, far: 900 },
    sun: { color: 0xffc9ad, intensity: 2.7, direction: [-0.66, 0.42, 0.5] },
    ambient: { sky: 0x9db2f0, ground: 0x8c93b8, intensity: 1.7 },
    night: false,
    road: {
      asphalt: 0x9dbbd2, lane: [0x8caac3, 0x86a4be], verge: [0xe9eef8, 0xdde5f3], line: 0xf3b23c, curb: [0x2f6fb8, 0xf4f7fc],
      rail: 0x8a5a3c, railAccent: 0xd8493a,
    },
    land: { low: 0xe4eaf6, high: 0xf0f3fa, rock: 0x7c84a0, peak: 0xffffff, peakLine: [70, 100], hills: 1.2, mountains: 1.5 },
  },
};

/** The stadium of the ball game: dusk, but well lit. */
export const STADIUM_THEME: Pick<Theme, 'sky' | 'fog' | 'sun' | 'ambient' | 'night'> = {
  sky: { top: 0x101a44, middle: 0x3b4f94, horizon: 0xe58f6e, sun: 0xffb27a, stars: 0.7, aurora: 0 },
  fog: { near: 200, far: 900 },
  sun: { color: 0xfff0d8, intensity: 2.6, direction: [-0.35, 0.85, 0.3] },
  ambient: { sky: 0xc6d4ff, ground: 0x5d7a55, intensity: 1.7 },
  night: false,
};
