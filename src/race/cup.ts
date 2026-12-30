import { MATCH_POINTS, RACE_POINTS } from '../config/cup';
import type { PlayerInfo } from '../net/protocol';
import { rankByScore } from './standings';

/** Championship points for one race or match. `score` is given for matches only. */
export function roundPoints(players: readonly PlayerInfo[], score: readonly [number, number] | null, drift = false): Map<string, number> {
  const racers = players.filter((p) => p.racing);
  if (score) {
    const [blue, orange] = score;
    const winner = blue === orange ? null : blue > orange ? 0 : 1;
    return new Map(
      racers.map((p) => {
        const result = winner === null ? MATCH_POINTS.draw : winner === p.team ? MATCH_POINTS.win : MATCH_POINTS.loss;
        return [p.id, result + p.goals * MATCH_POINTS.goal];
      }),
    );
  }
  if (drift) {
    // Out of time, but with points, still counts
    const drifters = rankByScore(racers.filter((p) => p.finish !== null || (p.score ?? 0) > 0));
    return new Map(drifters.map((p, i) => [p.id, RACE_POINTS[i] ?? 0]));
  }
  const finished = racers.filter((p) => p.finish !== null).sort((a, b) => a.finish! - b.finish!);
  return new Map(finished.map((p, i) => [p.id, RACE_POINTS[i] ?? 0]));
}

/** Everyone with the most points. More than one after a tie, none if nobody has any. */
export function leaders<T extends { points: number }>(players: readonly T[]): T[] {
  const best = Math.max(0, ...players.map((p) => p.points));
  return best > 0 ? players.filter((p) => p.points === best) : [];
}
