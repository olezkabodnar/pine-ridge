import { carConfig } from '../config/car';
import { dirtCar, villageConfig } from '../config/village';
import { angleDelta } from '../core/math';
import { createCarState, noControls, stepCar, type CarState, type Controls } from '../physics/carPhysics';
import type { RoadSpot, VillageMap } from './VillageMap';

export const STEP = 1 / 120;

export type DriveEvent = 'splash' | 'edge' | 'back';

/** One car that drives freely in the village. No rendering, sound or input. */
export class VillageDrive {
  readonly car: CarState;
  /** The road under the car, or close beside it. */
  road: RoadSpot | null = null;
  offRoad = false;
  onEvent: (event: DriveEvent) => void = () => {};
  private sunkFor = 0;
  private atEdge = false;

  constructor(private readonly map: VillageMap) {
    const { x, z, heading } = map.start;
    this.car = createCarState(x, z, heading, carConfig);
    this.road = map.roadAt(x, z);
  }

  /** Returns the speed of the hardest impact. */
  step(controls: Controls): number {
    const { car, map } = this;
    if (this.sunkFor > 0) return this.sink();
    const dirt = this.road !== null && !this.offRoad && !this.road.road.paved && !map.isPaved(car.x, car.z);
    stepCar(car, controls, dirt ? dirtCar : carConfig, this.offRoad, STEP);
    const impact = Math.max(this.collide(), this.stayOnMap());
    this.road = map.roadAt(car.x, car.z);
    this.offRoad = (this.road === null || this.road.distance > this.road.road.half + 0.5) && !map.isPaved(car.x, car.z);
    if (map.inWater(car.x, car.z)) {
      this.sunkFor = villageConfig.sunk;
      this.onEvent('splash');
    }
    return impact;
  }

  /** Puts the car on the nearest road, facing the way it was going. */
  toRoad(): void {
    const { car, map } = this;
    const { x, z, tx, tz } = map.nearestRoad(car.x, car.z);
    const along = Math.atan2(tx, tz);
    const heading = Math.abs(angleDelta(along, car.heading)) > Math.PI / 2 ? along + Math.PI : along;
    Object.assign(car, createCarState(x, z, heading, carConfig), { nitro: car.nitro });
    this.sunkFor = 0;
    this.road = map.roadAt(x, z);
    this.offRoad = false;
    this.onEvent('back');
  }

  private sink(): number {
    const { car } = this;
    this.sunkFor -= STEP;
    stepCar(car, noControls(), { ...carConfig, rollingDrag: 30 }, true, STEP);
    car.y -= 0.9 * STEP;
    if (this.sunkFor <= 0) this.toRoad();
    return 0;
  }

  /** Houses, fences, poles and trees. */
  private collide(): number {
    const { car, map } = this;
    const { radius, along, bounce, turn } = villageConfig.touch;
    let hardest = 0;
    for (const end of [along, -along]) {
      const [ox, oz] = [Math.sin(car.heading) * end, Math.cos(car.heading) * end];
      const hit = map.touch(car.x + ox, car.z + oz, radius);
      if (!hit) continue;
      const { depth, nx, nz } = hit;
      car.x += nx * depth;
      car.z += nz * depth;
      const into = -(car.vx * nx + car.vz * nz);
      if (into <= 0) continue;
      hardest = Math.max(hardest, into);
      car.vx += nx * into * (1 + bounce);
      car.vz += nz * into * (1 + bounce);
      // Hit on one end, the car swings round. Heading grows from +Z towards +X.
      car.heading += (oz * nx - ox * nz) * Math.min(into, 12) * turn;
    }
    return hardest;
  }

  private stayOnMap(): number {
    const { car, map } = this;
    let impact = 0;
    let edge = false;
    for (const [axis, speed, limit] of [['x', 'vx', map.half.x - 12], ['z', 'vz', map.half.z - 12]] as const) {
      if (Math.abs(car[axis]) < limit - 1) continue;
      edge = true;
      const side = Math.sign(car[axis]);
      if (Math.abs(car[axis]) < limit) continue;
      car[axis] = side * limit;
      const into = car[speed] * side;
      if (into <= 0) continue;
      impact = Math.max(impact, into * 0.3);
      car[speed] = -side * into * 0.2;
    }
    if (edge && !this.atEdge) this.onEvent('edge');
    this.atEdge = edge;
    return impact;
  }
}
