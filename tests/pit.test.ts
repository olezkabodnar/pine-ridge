import { describe, expect, it } from 'vitest';
import { pineRidge } from '../src/config/track';
import { noControls } from '../src/physics/carPhysics';
import { CarSimulation } from '../src/race/Simulation';
import { TrackPath } from '../src/tracks/TrackPath';

const path = new TrackPath(pineRidge);
const wrecked = { front: 0.9, rear: 0.4, left: 0.2, right: 0 };

/** Puts a damaged car at a place on the track, moving along it. */
function placed(distance: number, lateral: number, speed: number) {
  const sim = new CarSimulation(path);
  const s = path.at(Math.round(distance / path.spacing));
  Object.assign(sim.car, {
    x: s.x + s.rx * lateral, z: s.z + s.rz * lateral, vx: s.tx * speed, vz: s.tz * speed, heading: Math.atan2(s.tx, s.tz),
  });
  sim.projection = path.project(sim.car.x, sim.car.z);
  sim.damage = wrecked;
  return sim;
}

describe('pit stop', () => {
  const middle = (pineRidge.pit.boxFrom + pineRidge.pit.boxTo) / 2;

  it('repairs a slow car in the box completely', () => {
    const sim = placed(middle, 9.5, 0);
    for (let i = 0; i < 120; i++) sim.step(noControls());
    expect(sim.pitStatus).toBe('repairing');
    expect(sim.damage.front).toBeGreaterThan(0);
    expect(sim.damage.front).toBeLessThan(wrecked.front);
    for (let i = 0; i < 240; i++) sim.step(noControls());
    expect(sim.damage).toEqual({ front: 0, rear: 0, left: 0, right: 0 });
    expect(sim.pitStatus).toBe('none');
  });

  it('does not repair a car that is too fast, on the road, or outside the box', () => {
    const fast = placed(middle, 9.5, 20);
    fast.step(noControls());
    expect(fast.pitStatus).toBe('tooFast');
    expect(fast.damage).toBe(wrecked);
    for (const sim of [placed(middle, 0, 0), placed(200, 9.5, 0)]) {
      sim.step(noControls());
      expect(sim.pitStatus).toBe('none');
      expect(sim.damage).toBe(wrecked);
    }
  });

  it('is paved, unlike the verge elsewhere', () => {
    const lane = placed(-20, 9.5, 5);
    lane.step(noControls());
    expect(lane.offRoad).toBe(false);
    const verge = placed(-20, -9.5, 5);
    verge.step(noControls());
    expect(verge.offRoad).toBe(true);
  });
});
