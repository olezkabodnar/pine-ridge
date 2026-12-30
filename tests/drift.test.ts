import { describe, expect, it } from 'vitest';
import { carConfig } from '../src/config/car';
import { driftCar, driftScoring } from '../src/config/drift';
import { TRACKS } from '../src/config/track';
import { angleDelta, clamp } from '../src/core/math';
import { createCarState, localVelocity, noControls, stepCar, type Controls } from '../src/physics/carPhysics';
import { DriftScore, type DriftEvent } from '../src/race/DriftScore';
import { CarSimulation, STEP } from '../src/race/Simulation';
import { TimeTrial } from '../src/race/TimeTrial';
import { TrackPath } from '../src/tracks/TrackPath';
import { autopilot } from './helpers';

const slipOf = (car: ReturnType<typeof createCarState>) => {
  const { forward, right } = localVelocity(car);
  return Math.atan2(Math.abs(right), forward);
};

function drive(car: ReturnType<typeof createCarState>, seconds: number, controls: Partial<Controls>, cfg = driftCar): void {
  for (let t = 0; t < seconds; t += STEP) stepCar(car, { ...noControls(), ...controls }, cfg, false, STEP);
}

function afterTap(cfg = driftCar) {
  const car = createCarState(0, 0, 0, cfg);
  car.vz = 28;
  drive(car, 0.5, { throttle: 1, steer: 1, handbrake: true }, cfg);
  return car;
}

describe('drift handling', () => {
  it('holds a slide with the throttle after a tap of the handbrake', () => {
    const [drifter, normal] = [afterTap(), afterTap(carConfig)];
    drive(drifter, 2, { throttle: 1, steer: 1 });
    drive(normal, 2, { throttle: 1, steer: 1 }, carConfig);
    expect(slipOf(drifter)).toBeGreaterThan(0.35);
    expect(slipOf(drifter)).toBeLessThan(1);
    expect(Math.hypot(drifter.vx, drifter.vz)).toBeGreaterThan(15);
    expect(slipOf(normal)).toBeLessThan(0.15);
  });

  it('straightens up when the throttle or the steering is released', () => {
    for (const controls of [{ steer: 1 }, { throttle: 1 }]) {
      const car = afterTap();
      drive(car, 1.5, controls);
      expect(slipOf(car)).toBeLessThan(driftScoring.minAngle);
    }
  });

  it('can swing from one side to the other', () => {
    const car = afterTap();
    const before = Math.sign(localVelocity(car).right);
    drive(car, 1.5, { throttle: 1, steer: -1, handbrake: true });
    expect(Math.sign(localVelocity(car).right)).toBe(-before);
    expect(slipOf(car)).toBeGreaterThan(driftScoring.minAngle);
  });
});

describe('drift score', () => {
  const sliding = () => Object.assign(createCarState(0, 0, 0, driftCar), { vz: 20, vx: 14 });
  const straight = () => Object.assign(createCarState(0, 0, 0, driftCar), { vz: 20 });

  it('raises the multiplier along the chain and banks it after the grace time', () => {
    const score = new DriftScore(0, null);
    for (let d = 1; d <= 100; d++) score.step(0.05, sliding(), d, true, 0);
    expect(score.multiplier).toBeGreaterThan(1);
    const { chain } = score;
    const events: DriftEvent[] = [];
    for (let t = 0; t < driftScoring.grace + 0.2; t += 0.1) {
      const e = score.step(0.1, straight(), 101 + t, true, 0);
      if (e) events.push(e);
    }
    expect(events).toEqual([{ type: 'banked', points: chain }]);
    expect(score.lapScore).toBe(chain);
  });

  it('loses the chain in a crash, but keeps what is banked', () => {
    const score = new DriftScore(0, null);
    score.lapScore = 500;
    score.step(0.1, sliding(), 20, true, 0);
    expect(score.step(0.1, sliding(), 21, true, 5)?.type).toBe('lost');
    expect(score.chain).toBe(0);
    expect(score.lapScore).toBe(500);
  });

  it('gives nothing for old road or where sliding does not count', () => {
    const score = new DriftScore(100, null);
    for (let d = 50; d <= 100; d++) score.step(0.05, sliding(), d, true, 0);
    for (let d = 100; d <= 150; d++) score.step(0.05, sliding(), d, false, 0);
    expect(score.chain).toBe(0);
  });

  it('keeps the best lap', () => {
    const score = new DriftScore(0, 200);
    score.step(0.1, sliding(), 10, true, 0);
    expect(score.finishLap().isBest).toBe(false);
    score.step(0.1, sliding(), 60, true, 0);
    const lap = score.finishLap();
    expect(lap.isBest).toBe(true);
    expect(score.best).toBe(lap.score);
    expect(score.lapScore).toBe(0);
  });
});

/** Follows the road like the autopilot, but throws the car sideways into every corner. */
function driftPilot(sim: CarSimulation): Controls {
  const { car, path, projection } = sim;
  const speed = Math.hypot(car.vx, car.vz);
  const at = (metres: number) => path.at(projection.index + Math.round(metres / path.spacing));
  const target = at(6 + speed * 0.4);
  const error = angleDelta(Math.atan2(car.vx, car.vz), Math.atan2(target.x - car.x, target.z - car.z));
  const corner = Math.abs(at(speed * 0.25).curvature) > 0.012;
  if (!corner || speed < 10) return autopilot(sim);
  let limit = Infinity;
  for (let d = 0; d < 100; d += path.spacing) limit = Math.min(limit, Math.sqrt(13 / Math.max(Math.abs(at(d).curvature), 0.001) + 2 * 14 * d));
  const slow = speed > limit + 1;
  return { throttle: slow ? 0 : 1, brake: slow ? 1 : 0, steer: clamp(-error * 5, -1, 1), handbrake: !slow && slipOf(car) < 0.27, nitro: false };
}

function lap(track: (typeof TRACKS)[number], pilot: (sim: CarSimulation) => Controls) {
  const path = new TrackPath(track);
  const sim = new CarSimulation(path, undefined, driftCar);
  const race = new TimeTrial(path.length, 3, sim.projection.distance, null);
  const score = new DriftScore(race.progress, null);
  let hits = 0;
  let time = 0;
  for (; time < 150 && race.lap < 2; time += STEP) {
    const impact = race.running ? sim.step(pilot(sim)) : 0;
    if (impact > 0) hits++;
    race.update(STEP, sim.projection.distance);
    if (race.running && race.lap < 2) score.step(STEP, sim.car, race.progress, sim.canDrift, impact);
  }
  return { finished: race.lap === 2, hits, time, score: score.finishLap().score };
}

describe('drift lap', () => {
  it.each(TRACKS)('of $name can be driven cleanly, and drifting scores far more', (track) => {
    const clean = lap(track, autopilot);
    const wild = lap(track, driftPilot);
    console.log(track.name, JSON.stringify({ clean, wild }));
    expect(clean.finished).toBe(true);
    expect(clean.hits).toBe(0);
    expect(wild.finished).toBe(true);
    expect(wild.score).toBeGreaterThan(500);
    expect(wild.score).toBeGreaterThan(clean.score * 2);
  });
});
