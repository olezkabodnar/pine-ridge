import { CatmullRomCurve3, Vector3 } from 'three';
import type { TrackConfig } from '../config/track';
import { clamp, mod } from '../core/math';

export interface TrackSample {
  x: number;
  y: number;
  z: number;
  /** Unit direction of travel. */
  tx: number;
  tz: number;
  /** Unit vector pointing to the driver's right. */
  rx: number;
  rz: number;
  /** Height gained per metre travelled. */
  grade: number;
  /** 1 / radius. Positive bends right. */
  curvature: number;
}

export interface TrackProjection {
  /** Nearest sample; pass it back as the hint for the next lookup. */
  index: number;
  /** Distance along the lap, from 0 to `length`. */
  distance: number;
  /** Offset from the centre line. Positive is to the right. */
  lateral: number;
  height: number;
  grade: number;
  tx: number;
  tz: number;
}

const SAMPLE_SPACING = 2;
const SEARCH_WINDOW = 8;

/** The track's centre line, sampled at even spacing. Contains no rendering code. */
export class TrackPath {
  readonly samples: TrackSample[];
  readonly length: number;
  readonly spacing: number;

  constructor(readonly config: TrackConfig) {
    const curve = new CatmullRomCurve3(
      config.points.map(([x, z, y]) => new Vector3(x, y, z)),
      true,
      'centripetal',
    );
    curve.arcLengthDivisions = 4000;
    const count = Math.round(curve.getLength() / SAMPLE_SPACING);
    const pts = curve.getSpacedPoints(count).slice(0, count);

    this.samples = pts.map((p, i) => {
      const prev = pts[mod(i - 1, count)];
      const next = pts[(i + 1) % count];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz);
      const tx = dx / len;
      const tz = dz / len;
      return { x: p.x, y: p.y, z: p.z, tx, tz, rx: -tz, rz: tx, grade: (next.y - prev.y) / len, curvature: 0 };
    });

    let total = 0;
    this.samples.forEach((s, i) => {
      const a = this.samples[mod(i - 2, count)];
      const b = this.samples[(i + 2) % count];
      const next = this.samples[(i + 1) % count];
      s.curvature = (b.tx * a.rx + b.tz * a.rz) / (4 * SAMPLE_SPACING);
      total += Math.hypot(next.x - s.x, next.z - s.z);
    });
    this.length = total;
    this.spacing = total / count;
  }

  at(index: number): TrackSample {
    return this.samples[mod(index, this.samples.length)];
  }

  /** A point at a distance along the lap and an offset to the right. */
  pointAt(distance: number, lateral: number): { x: number; y: number; z: number; tx: number; tz: number } {
    const s = this.at(Math.round(distance / this.spacing));
    const along = distance - Math.round(distance / this.spacing) * this.spacing;
    return {
      x: s.x + s.rx * lateral + s.tx * along, y: s.y + s.grade * along, z: s.z + s.rz * lateral + s.tz * along,
      tx: s.tx, tz: s.tz,
    };
  }

  /** Distance from the start line, negative just before it. */
  fromStart(distance: number): number {
    return distance > this.length / 2 ? distance - this.length : distance;
  }

  /** Finds the closest point on the centre line. Without a hint it searches the whole lap. */
  project(x: number, z: number, hint?: number): TrackProjection {
    const n = this.samples.length;
    const from = hint === undefined ? 0 : hint - SEARCH_WINDOW;
    const to = hint === undefined ? n - 1 : hint + SEARCH_WINDOW;
    let best = 0;
    let bestDist = Infinity;
    for (let i = from; i <= to; i++) {
      const s = this.at(i);
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = mod(i, n);
      }
    }

    const s = this.samples[best];
    const dx = x - s.x;
    const dz = z - s.z;
    const along = clamp(dx * s.tx + dz * s.tz, -this.spacing, this.spacing);
    return {
      index: best,
      distance: mod(best * this.spacing + along, this.length),
      lateral: dx * s.rx + dz * s.rz,
      height: s.y + s.grade * along,
      grade: s.grade,
      tx: s.tx,
      tz: s.tz,
    };
  }
}
