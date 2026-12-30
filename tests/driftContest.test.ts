import { describe, expect, it } from 'vitest';
import { BOT_LEVELS, type BotLevel } from '../src/config/bots';
import { TRACKS, type TrackConfig } from '../src/config/track';
import { DriftContest } from '../src/race/DriftContest';
import { STEP } from '../src/race/Simulation';
import { TrackPath } from '../src/tracks/TrackPath';

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

function contest(track: TrackConfig, level: BotLevel, count: number, seed = 7) {
  const result = new DriftContest(new TrackPath(track), 3, level, () => {}, seeded(seed));
  for (let i = 0; i < count; i++) result.add(`b${i}`, i + 1);
  const from = performance.now();
  result.finishRest();
  return { bots: result.bots, took: performance.now() - from };
}

describe('drift bots', { timeout: 30_000 }, () => {
  it.each(TRACKS)('score more with each level on $name', (track) => {
    const totals = BOT_LEVELS.map((level) => {
      const scores = [1, 2, 3, 4, 5, 6].map((seed) => contest(track, level, 1, seed * 991).bots[0]);
      expect(scores.every((b) => b.finished)).toBe(true);
      return scores.reduce((sum, b) => sum + b.score.total, 0) / scores.length;
    });
    console.log(track.name, totals.map(Math.round).join(' / '));
    expect(totals[0]).toBeGreaterThan(300);
    expect(totals[1]).toBeGreaterThan(totals[0]);
    expect(totals[2]).toBeGreaterThan(totals[1]);
  });

  it.each(TRACKS)('all finish and score together on $name', (track) => {
    const { bots, took } = contest(track, 'normal', 7);
    console.log(track.name, bots.map((b) => b.score.total).join(' '), `${took.toFixed(0)} ms`);
    expect(bots.every((b) => b.finished && b.score.total > 0)).toBe(true);
  });

  it('go on from where another game left them', () => {
    const path = new TrackPath(TRACKS[1]);
    const first = new DriftContest(path, 3, 'normal', () => {}, seeded(7));
    first.add('b0', 1);
    const [old] = first.bots;
    while (old.progress < path.length * 1.5) first.step(STEP, []);
    const banked = old.score.total;
    expect(banked).toBeGreaterThan(0);

    const finished: string[] = [];
    const next = new DriftContest(path, 3, 'normal', (b) => finished.push(b.id), seeded(7));
    next.add('b0', 1, { car: { ...old.sim.car }, damage: old.sim.damage, progress: old.progress, clock: old.sim.clock, score: banked });
    const [bot] = next.bots;
    expect(bot.score.total).toBe(banked);
    next.step(STEP, []);
    expect(bot.progress - old.progress).toBeLessThan(1);
    next.finishRest();
    expect(finished).toEqual(['b0']);
    // Exactly the laps that were left
    expect(bot.progress).toBeGreaterThanOrEqual(path.length * 3);
    expect(bot.progress).toBeLessThan(path.length * 3 + 2);
    expect(bot.score.total).toBeGreaterThan(banked);
  });
});
