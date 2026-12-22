import { describe, expect, it } from 'vitest';
import { TRACKS } from '../src/config/track';
import { CarSimulation, STEP } from '../src/race/Simulation';
import { TimeTrial, type RaceEvent } from '../src/race/TimeTrial';
import { TrackPath } from '../src/tracks/TrackPath';
import { mod } from '../src/core/math';
import { autopilot } from './helpers';

function started(best: TimeTrial['best'] = null) {
  const race = new TimeTrial(300, 3, 295, best);
  while (!race.running) race.update(0.1, 295);
  return race;
}

/** Drives at a constant speed from just before the line and collects events. */
function run(race: TimeTrial, from: number, to: number, speed: number) {
  const events: RaceEvent[] = [];
  const dir = Math.sign(to - from);
  for (let d = from; (to - d) * dir > 0; d += dir * speed * 0.1) events.push(...race.update(0.1, mod(d, 300)));
  return events;
}

describe('TimeTrial', () => {
  it('counts down 3, 2, 1, go', () => {
    const race = new TimeTrial(300, 3, 295, null);
    const events: RaceEvent[] = [];
    while (!race.running) events.push(...race.update(0.01, 295));
    expect(events.map((e) => (e.type === 'count' ? e.value : e.type))).toEqual([3, 2, 1, 'go']);
  });

  it('times sectors and laps, and reports the gap to the best lap', () => {
    const race = started();
    const events = run(race, -5, 610, 20);
    expect(events.map((e) => e.type)).toEqual(['split', 'split', 'lap', 'split', 'split', 'lap']);
    const lap = events[5];
    if (lap.type !== 'lap') throw new Error('expected a lap');
    expect(lap.time).toBeCloseTo(15, 5);
    expect(lap.isBest).toBe(true);
  });

  it('does not award a lap for reversing over the line', () => {
    const race = started();
    const events = [...run(race, -5, 20, 20), ...run(race, 20, -40, 20), ...run(race, -40, 20, 20)];
    expect(events).toEqual([]);
    expect(race.lap).toBe(1);
  });
});

describe('full lap', () => {
  it.each(TRACKS)('of $name can be driven cleanly in a sensible time', (track) => {
    const path = new TrackPath(track);
    const sim = new CarSimulation(path);
    const race = new TimeTrial(path.length, 3, sim.projection.distance, null);
    let hits = 0;
    for (let t = 0; t < 200 && race.lap < 3; t += STEP) {
      if (race.running && sim.step(autopilot(sim)) > 0) hits++;
      race.update(STEP, sim.projection.distance);
    }
    console.log(`${track.name}: length ${path.length.toFixed(0)} m, best lap ${race.best?.time.toFixed(2)} s`);
    expect(race.lap).toBe(3);
    expect(hits).toBe(0);
    expect(race.best!.time).toBeGreaterThan(30);
    expect(race.best!.time).toBeLessThan(90);
  });
});
