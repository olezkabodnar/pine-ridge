import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, type BotLevel } from '../src/config/bots';
import { TRACKS, type TrackConfig } from '../src/config/track';
import type { ItemEvent } from '../src/items/ItemField';
import { RaceBots } from '../src/race/RaceBots';
import { STEP } from '../src/race/Simulation';
import { TrackPath } from '../src/tracks/TrackPath';

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

/** Races bots against each other and returns their finish times. */
function race(track: TrackConfig, level: BotLevel, count: number, laps: number, items: boolean) {
  const path = new TrackPath(track);
  const finished = new Map<string, number>();
  const events: ItemEvent[] = [];
  let time = 0;
  const bots = new RaceBots(path, laps, level, items, {
    onItem: (_, e) => events.push(e),
    onFinish: (id) => finished.set(id, time),
  }, seeded(7));
  for (let i = 0; i < count; i++) bots.add(`b${i}`, i);
  for (; time < 200 * laps && finished.size < count; time += STEP) {
    bots.step(STEP, [], bots.bots.filter((b) => !b.finished).sort((a, b) => b.progress - a.progress).map((b) => b.id));
  }
  return { finished, events, bots };
}

describe('race bots', { timeout: 30_000 }, () => {
  it.each(TRACKS)('get faster with each level on $name', (track) => {
    const times = BOT_LEVELS.map((level) => race(track, level, 1, 2, false).finished.get('b0') ?? Infinity);
    expect(times[2]).toBeLessThan(times[1]);
    expect(times[1]).toBeLessThan(times[0]);
    expect(times[0]).toBeLessThan(400);
  });

  it.each(TRACKS)('all finish a full race with items on $name', (track) => {
    const { finished, events } = race(track, 'normal', 7, 2, true);
    expect(finished.size).toBe(7);
    expect(events.some((e) => e.k === 'box')).toBe(true);
    expect(events.some((e) => e.k !== 'box' && e.k !== 'gone')).toBe(true);
  });

  it('go on from where another game left them', () => {
    const path = new TrackPath(TRACKS[0]);
    const { bots } = race(TRACKS[0], 'normal', 1, 1, false);
    const [old] = bots.bots;
    const next = new RaceBots(path, 3, 'normal', false, { onItem: () => {}, onFinish: () => {} });
    next.add('b0', 0, { car: { ...old.sim.car }, damage: old.sim.damage, progress: old.progress, clock: old.sim.clock, score: 0 });
    next.step(STEP, [], ['b0']);
    const moved = next.bots[0].progress - old.progress;
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(1);
  });
});
