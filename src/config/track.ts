import { circuit, type TrackPoint } from './circuit';
import type { Stunts } from './stunts';

export type ThemeName = 'forest' | 'city' | 'snow' | 'stunt';

export interface TrackConfig {
  id: string;
  name: string;
  /** One short line for the map picker. */
  tagline: string;
  theme: ThemeName;
  /** Multiplies the car's cornering limit and sideways grip. 1 is dry asphalt. */
  surface: { cornering: number; grip: number };
  /** Centre line as [x, z, height]. The first point is the start line. */
  points: TrackPoint[];
  roadHalfWidth: number;
  /** Distance from the centre line to the barriers. */
  barrierOffset: number;
  /** Number of timed sectors in a lap. */
  sectors: number;
  /** Paved lane on the right-hand verge. Distances are in metres from the start line. */
  pit: { laneFrom: number; laneTo: number; boxFrom: number; boxTo: number; speedLimit: number };
  stunts?: Stunts;
}

export const pineRidge: TrackConfig = {
  id: 'pine-ridge',
  name: 'Pine Ridge',
  tagline: 'Fast and flowing',
  theme: 'forest',
  surface: { cornering: 1, grip: 1 },
  points: [
    [0, 0, 0],
    [0, 130, 1],
    [32, 215, 4],
    [110, 248, 8],
    [185, 210, 11],
    [208, 130, 11],
    [262, 75, 9],
    [345, 75, 7],
    [405, 15, 5],
    [390, -75, 3],
    [310, -115, 2],
    [230, -80, 3],
    [150, -75, 5],
    [112, -140, 6],
    [150, -215, 5],
    [115, -290, 3],
    [40, -285, 1],
    [2, -215, 0],
    [0, -110, 0],
  ],
  roadHalfWidth: 7,
  barrierOffset: 12,
  sectors: 3,
  // 8.34 m/s is 30 km/h
  pit: { laneFrom: -40, laneTo: 56, boxFrom: 6, boxTo: 34, speedLimit: 8.34 },
};

export const neonHarbor: TrackConfig = {
  id: 'neon-harbor',
  name: 'Neon Harbor',
  tagline: 'Night city, sharp corners',
  theme: 'city',
  surface: { cornering: 1, grip: 1 },
  points: circuit([
    [0, 200, 38, 0],
    [130, 200, 38, 0],
    [130, 100, 34, 0],
    [255, 100, 34, 0],
    [255, 250, 45, 0],
    [410, 250, 60, 0],
    [410, 10, 40, 0],
    [300, 10, 36, 0],
    [300, -110, 45, 0],
    [170, -110, 36, 0],
    [170, -20, 32, 0],
    [85, -20, 32, 0],
    [85, -210, 40, 0],
    [0, -210, 40, 0],
  ]),
  roadHalfWidth: 7,
  barrierOffset: 12,
  sectors: 3,
  pit: { laneFrom: -40, laneTo: 56, boxFrom: 6, boxTo: 34, speedLimit: 8.34 },
};

export const frostpeak: TrackConfig = {
  id: 'frostpeak',
  name: 'Frostpeak',
  tagline: 'Slippery mountain pass',
  theme: 'snow',
  surface: { cornering: 0.88, grip: 0.7 },
  points: circuit([
    [0, 180, 45, 0],
    [60, 250, 40, 5],
    [330, 250, 28, 15],
    [330, 190, 28, 18],
    [110, 190, 28, 23],
    [110, 130, 28, 25],
    [360, 130, 45, 28],
    [400, 20, 50, 22],
    [300, -60, 40, 16],
    [210, 10, 38, 13],
    [110, -50, 40, 8],
    [130, -170, 45, 3],
    [0, -220, 45, 0],
  ]),
  roadHalfWidth: 7,
  barrierOffset: 12,
  sectors: 3,
  pit: { laneFrom: -40, laneTo: 56, boxFrom: 6, boxTo: 34, speedLimit: 8.34 },
};

export const volcanoBay: TrackConfig = {
  id: 'volcano-bay',
  name: 'Volcano Bay',
  tagline: 'Loop, sharks and lava',
  theme: 'stunt',
  surface: { cornering: 1.08, grip: 1.1 },
  points: circuit([
    [0, 260, 55, 0],
    [430, 260, 60, 0],
    [430, -90, 50, 0],
    [300, -90, 40, 2],
    [300, -230, 45, 6],
    [170, -230, 40, 8],
    [170, -110, 40, 6],
    [85, -110, 35, 4],
    [85, -230, 40, 1],
    [0, -230, 40, 0],
  ]),
  roadHalfWidth: 7,
  barrierOffset: 12,
  sectors: 3,
  pit: { laneFrom: -40, laneTo: 56, boxFrom: 6, boxTo: 34, speedLimit: 8.34 },
  stunts: {
    boosts: [
      { at: 84, side: 0 },
      { at: 312, side: -3.4 }, { at: 312, side: 3.4 }, { at: 326, side: 0 },
      { at: 692, side: -3.4 }, { at: 692, side: 3.4 }, { at: 706, side: 0 },
      { at: -120, side: -3.6 }, { at: -98, side: 3.6 },
    ],
    jumps: [{ at: 366, over: 'sharks' }, { at: 746, over: 'lava' }],
    loop: { at: 104 },
    bombs: [
      { at: 530, side: -2.5, every: 7, first: 9 }, { at: 552, side: 3, every: 7, first: 11.5 },
      { at: 868, side: 2.5, every: 6, first: 8 },
      { at: 1010, side: -2.5, every: 6.5, first: 6 }, { at: 1130, side: 2.5, every: 7.5, first: 10 },
      { at: 1395, side: 0, every: 6, first: 7 },
    ],
    volcano: { x: 205, z: 75, radius: 135, height: 105, crater: 20 },
  },
};

export const TRACKS = [pineRidge, neonHarbor, frostpeak, volcanoBay];

export const findTrack = (id: unknown): TrackConfig | undefined => TRACKS.find((t) => t.id === id);
