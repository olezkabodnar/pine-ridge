import { circuit, type TrackPoint } from './circuit';

export type ThemeName = 'forest' | 'city' | 'snow';

export interface TrackConfig {
  id: string;
  name: string;
  /** One short line for the map picker. */
  tagline: string;
  theme: ThemeName;
  /** Multiplies the car's cornering limit and sideways grip. 1 is dry asphalt. */
  surface: { cornering: number; grip: number };
  /** Distances of the rows of item boxes from the start line. */
  itemRows: number[];
  /** Centre line as [x, z, height]. The first point is the start line. */
  points: TrackPoint[];
  roadHalfWidth: number;
  /** Distance from the centre line to the barriers. */
  barrierOffset: number;
  /** Number of timed sectors in a lap. */
  sectors: number;
  /** Paved lane on the right-hand verge. Distances are in metres from the start line. */
  pit: { laneFrom: number; laneTo: number; boxFrom: number; boxTo: number; speedLimit: number };
}

export const pineRidge: TrackConfig = {
  id: 'pine-ridge',
  name: 'Pine Ridge',
  tagline: 'Fast and flowing',
  theme: 'forest',
  surface: { cornering: 1, grip: 1 },
  itemRows: [230, 610, 1010, 1390],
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
  itemRows: [330, 720, 1130, 1560],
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
  itemRows: [330, 760, 1180, 1600],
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

export const TRACKS = [pineRidge, neonHarbor, frostpeak];

export const findTrack = (id: unknown): TrackConfig | undefined => TRACKS.find((t) => t.id === id);
