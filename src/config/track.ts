export interface TrackConfig {
  id: string;
  name: string;
  /** Centre line as [x, z, height]. The first point is the start line. */
  points: [number, number, number][];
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
