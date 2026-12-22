import { describe, expect, it } from 'vitest';
import { frostpeak, pineRidge } from '../src/config/track';
import { noControls } from '../src/physics/carPhysics';
import { CarSimulation } from '../src/race/Simulation';
import { TrackPath } from '../src/tracks/TrackPath';

const path = new TrackPath(pineRidge);

describe('barriers', () => {
  it.each([-1, -0.3, 0, 0.3, 1])('keep a flat-out car on the track with steering at %s', (steer) => {
    const sim = new CarSimulation(path);
    for (let i = 0; i < 120 * 60; i++) {
      sim.step({ ...noControls(), throttle: 1, steer });
      // Search the whole lap, so a wrong hint cannot hide an escape.
      if (i % 60 === 0) {
        expect(Math.abs(path.project(sim.car.x, sim.car.z).lateral)).toBeLessThan(pineRidge.barrierOffset);
      }
    }
    // The nose must not poke through, whatever angle the car ends up at.
    expect(Math.abs(sim.projection.lateral) + sim.sideReach()).toBeLessThan(pineRidge.barrierOffset + 0.6);
    expect(Number.isFinite(sim.car.x + sim.car.z + sim.car.heading)).toBe(true);
  });

  it("lets a car reverse out after hitting the rail nose first", () => {
    const sim = new CarSimulation(path);
    sim.car.heading -= Math.PI / 2;
    for (let i = 0; i < 240; i++) sim.step({ ...noControls(), throttle: 1 });
    const nose = Math.abs(sim.projection.lateral) + sim.sideReach();
    expect(nose).toBeGreaterThan(pineRidge.barrierOffset - 0.5);
    expect(nose).toBeLessThan(pineRidge.barrierOffset + 0.1);
    for (let i = 0; i < 120; i++) sim.step({ ...noControls(), brake: 1 });
    expect(Math.abs(sim.projection.lateral)).toBeLessThan(pineRidge.barrierOffset - 4);
  });
});

it('snow slides more than asphalt', () => {
  const slide = (track: typeof pineRidge) => {
    const sim = new CarSimulation(new TrackPath(track));
    let most = 0;
    for (let i = 0; i < 120 * 4; i++) {
      sim.step({ ...noControls(), throttle: 1, steer: i > 380 ? 1 : 0 });
      const { heading, vx, vz } = sim.car;
      most = Math.max(most, Math.abs(-vx * Math.cos(heading) + vz * Math.sin(heading)));
    }
    return most;
  };
  expect(slide(frostpeak)).toBeGreaterThan(slide(pineRidge) * 1.1);
});
