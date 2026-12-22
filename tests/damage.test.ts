import { describe, expect, it } from 'vitest';
import { carConfig } from '../src/config/car';
import { pineRidge } from '../src/config/track';
import { noControls } from '../src/physics/carPhysics';
import { addImpact, damagedConfig, noDamage } from '../src/physics/damage';
import { CarSimulation } from '../src/race/Simulation';
import { TrackPath } from '../src/tracks/TrackPath';
import { autopilot } from './helpers';

const path = new TrackPath(pineRidge);

/** Launches the car straight at the right-hand rail, turned by `turn` from the track direction. */
function crash(turn: number, speed: number) {
  const sim = new CarSimulation(path);
  const { rx, rz } = path.at(sim.projection.index);
  sim.car.heading += turn;
  sim.car.vx = rx * speed;
  sim.car.vz = rz * speed;
  let hit = 0;
  for (let i = 0; i < 240 && !hit; i++) {
    // Coast sideways without tyre grip, so only the direction of the hit matters.
    sim.car.grip = 0;
    sim.car.vx = rx * speed;
    sim.car.vz = rz * speed;
    hit = sim.step(noControls());
  }
  expect(hit).toBeGreaterThan(0);
  return sim.damage;
}

describe('damage', () => {
  it('lands on the side of the car that hit the rail', () => {
    const quarter = Math.PI / 2;
    const worst = (d: object) => Object.entries(d).sort((a, b) => b[1] - a[1])[0][0];
    expect(worst(crash(0, 20))).toBe('right');
    expect(worst(crash(-quarter, 20))).toBe('front');
    expect(worst(crash(quarter, 20))).toBe('rear');
    expect(worst(crash(Math.PI, 20))).toBe('left');
  });

  it('ignores light scrapes and grows with impact speed', () => {
    const start = noDamage();
    expect(addImpact(start, 2, 1, 0)).toBe(start);
    expect(addImpact(start, 25, 1, 0).front).toBeGreaterThan(addImpact(start, 10, 1, 0).front);
  });

  it('never exceeds 1', () => {
    let d = noDamage();
    for (let i = 0; i < 20; i++) d = addImpact(d, 60, 1, 1);
    expect(d).toEqual({ front: 1, rear: 0, left: 0, right: 1 });
  });

  it('leaves an intact car unchanged', () => {
    expect(damagedConfig(carConfig, noDamage())).toEqual(carConfig);
  });

  it('slows a wrecked car but keeps it drivable for a full lap', () => {
    const lap = (wrecked: boolean) => {
      const sim = new CarSimulation(path);
      if (wrecked) sim.damage = { front: 1, rear: 1, left: 1, right: 1 };
      let time = 0;
      let last = sim.projection.distance - path.length;
      let driven = last;
      while (driven < path.length && time < 200) {
        sim.step(autopilot(sim));
        time += 1 / 120;
        const step = sim.projection.distance - ((last % path.length) + path.length) % path.length;
        driven += step < -path.length / 2 ? step + path.length : step;
        last = sim.projection.distance;
      }
      return time;
    };
    const intact = lap(false);
    const wrecked = lap(true);
    console.log(`lap: intact ${intact.toFixed(1)} s, wrecked ${wrecked.toFixed(1)} s`);
    expect(wrecked).toBeGreaterThan(intact + 1);
    expect(wrecked).toBeLessThan(intact * 1.3);
  });
});
