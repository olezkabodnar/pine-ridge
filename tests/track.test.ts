import { describe, expect, it } from 'vitest';
import { pineRidge } from '../src/config/track';
import { TrackPath } from '../src/tracks/TrackPath';

const path = new TrackPath(pineRidge);

describe('Pine Ridge layout', () => {
  it('has corners wide enough for the barriers', () => {
    const minRadius = 1 / Math.max(...path.samples.map((s) => Math.abs(s.curvature)));
    expect(minRadius).toBeGreaterThan(pineRidge.barrierOffset + 8);
  });

  it('keeps separate parts of the track apart', () => {
    const n = path.samples.length;
    let closest = Infinity;
    for (let i = 0; i < n; i++) {
      for (let j = i + 50; j < n; j++) {
        if (n - j + i < 50) continue;
        const a = path.samples[i];
        const b = path.samples[j];
        closest = Math.min(closest, Math.hypot(a.x - b.x, a.z - b.z));
      }
    }
    expect(closest).toBeGreaterThan(pineRidge.barrierOffset * 2 + 15);
  });
});

describe('TrackPath.project', () => {
  it('recovers distance and side offset', () => {
    for (const i of [0, 100, 400]) {
      const s = path.at(i);
      const p = path.project(s.x + s.rx * 5, s.z + s.rz * 5);
      expect(p.lateral).toBeCloseTo(5, 3);
      expect(p.index).toBe(i);
    }
  });

  it('gives right-hand bends positive curvature', () => {
    // The first corner goes from +Z to +X, which is a left turn.
    const corner = path.project(32, 215);
    expect(path.at(corner.index).curvature).toBeLessThan(0);
  });
});
