import { CatmullRomCurve3, Vector3 } from 'three';
import type { TrackConfig } from '../config/track';
import { stuntConfig } from '../config/stunts';
import { clamp, lerp, mod, smoothstep } from '../core/math';
import { Loop, LOOP_LENGTH, type LoopFrame } from './loop';

export interface TrackSample {
  x: number;
  y: number;
  /** Height without the ramps of jumps. */
  base: number;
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

/** A piece of road that is missing. */
export interface Gap { from: number; to: number; over: 'sharks' | 'lava' }

const SAMPLE_SPACING = 2;
const SEARCH_WINDOW = 8;

/** The track's centre line, sampled at even spacing. Contains no rendering code. */
export class TrackPath {
  readonly samples: TrackSample[];
  readonly length: number;
  readonly spacing: number;
  readonly gaps: Gap[] = [];
  readonly loop: { from: number; to: number; shape: Loop } | null = null;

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
      return { x: p.x, y: p.y, base: p.y, z: p.z, tx, tz, rx: -tz, rz: tx, grade: (next.y - prev.y) / len, curvature: 0 };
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

    const { stunts } = config;
    if (!stunts) return;
    // Everything starts and ends on a sample, where the road mesh can be cut
    const snap = (d: number) => Math.round(d / this.spacing) * this.spacing;
    this.gaps = stunts.jumps.map(({ at, over }) => ({ from: snap(at), to: snap(at + stuntConfig.jump.gap), over }));
    this.samples.forEach((s, i) => (s.y = s.base + this.rampAt(i * this.spacing)));
    this.samples.forEach((s, i) => (s.grade = (this.at(i + 1).y - this.at(i - 1).y) / (2 * this.spacing)));
    const from = snap(stunts.loop.at);
    const to = snap(from + LOOP_LENGTH);
    this.loop = { from, to, shape: new Loop(this.at(Math.round(from / this.spacing)), to - from) };
  }

  /** Extra height near a jump. Over the gap it goes straight from one end of the road to the other. */
  private rampAt(d: number): number {
    const { ramp, lip, landing, landingRamp } = stuntConfig.jump;
    for (const { from, to } of this.gaps) {
      if (d > from - ramp && d <= from) return lip * ((d - from + ramp) / ramp) ** 2;
      if (d > from && d < to) return lerp(lip, landing, (d - from) / (to - from));
      if (d >= to && d < to + landingRamp) return landing * (1 - smoothstep(0, landingRamp, d - to));
    }
    return 0;
  }

  gapAt(distance: number): Gap | null {
    return this.gaps.find((g) => distance > g.from && distance < g.to) ?? null;
  }

  inLoop(distance: number): boolean {
    return this.loop !== null && distance > this.loop.from && distance < this.loop.to;
  }

  /** Where something on the loop really is. Null everywhere else. */
  loopFrame({ distance, lateral }: Pick<TrackProjection, 'distance' | 'lateral'>): LoopFrame | null {
    return this.loop && this.inLoop(distance) ? this.loop.shape.frame(distance - this.loop.from, lateral) : null;
  }

  /** Distance from the centre line to the barriers. */
  barrierAt(distance: number): number {
    const { barrierOffset } = this.config;
    if (!this.loop) return barrierOffset;
    const { wall, taper } = stuntConfig.loop;
    const away = Math.max(this.loop.from - distance, distance - this.loop.to, 0);
    return lerp(wall, barrierOffset, smoothstep(0, taper, away));
  }

  /** True if something lying on the road here would be on a ramp, in a gap, on the loop or on a boost pad. */
  private inStunt(distance: number): boolean {
    const { ramp, landingRamp } = stuntConfig.jump;
    return (
      this.gaps.some((g) => distance > g.from - ramp - 25 && distance < g.to + landingRamp) ||
      (this.loop !== null && distance > this.loop.from - 30 && distance < this.loop.to + 15) ||
      (this.config.stunts?.boosts.some((b) => Math.abs(mod(b.at, this.length) - distance) < 14) ?? false)
    );
  }

  /** The first place from here on that is ordinary road. */
  plainRoad(distance: number, room: number): number {
    let d = distance;
    while (this.inStunt(d) || this.inStunt(d + room)) d += 5;
    return d;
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
