import { carConfig, type CarConfig } from './car';

export const VILLAGE_ID = 'babyntsi';
export const VILLAGE_NAME = 'Babyntsi';

/** Where free ride starts: metres west and north of the middle of the map. */
export const VILLAGE_START = { x: 212, z: 330 };

export type RoadKind = 'main' | 'street' | 'lane' | 'track';

/** Half the width of each kind of road, a little wider than the real ones. */
export const ROAD_HALF_WIDTH: Record<RoadKind, number> = { main: 4, street: 3.2, lane: 2.4, track: 1.7 };

/** Dirt and gravel: slower and looser than asphalt. */
export const dirtCar: CarConfig = { ...carConfig, topSpeed: 46, grip: carConfig.grip * 0.62, maxLateralAccel: carConfig.maxLateralAccel * 0.8 };

export const villageConfig = {
  /** Plots along the streets that have no mapped house. */
  plot: { width: 24, setback: 5, fenceGap: 3.1, gate: 4.5 },
  poleEvery: 42,
  /** Circles that stand for the car when it touches something. */
  touch: { radius: 1, along: 1.15, bounce: 0.22, turn: 0.012 },
  /** Seconds in a pond before the car is put back on a road. */
  sunk: 1.4,
};

/** Signs with the village's name, close to these places on the main roads. */
export const ENTRANCES = [{ x: 948, z: -1480 }, { x: -475, z: 865 }, { x: 698, z: 1115 }, { x: -1091, z: -1115 }];
