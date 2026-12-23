import { stuntConfig } from '../config/stunts';
import { lerp, smoothstep } from '../core/math';
import type { Vec } from '../physics/tilt';

const cfg = stuntConfig.loop;
const STEPS = 600;

/**
 * Side view of the loop. Like on a real one, the bend starts gently and is tightest at the top,
 * which makes it a teardrop instead of a circle.
 */
const profile = (() => {
  const points = [{ forward: 0, height: 0 }];
  const ds = cfg.round / STEPS;
  let [forward, height] = [0, 0];
  for (let i = 0; i < STEPS; i++) {
    const u = 2 * Math.PI * ((i + 0.5) / STEPS);
    const angle = u - cfg.ease * Math.sin(u);
    forward += Math.cos(angle) * ds;
    height += Math.sin(angle) * ds;
    points.push({ forward, height });
  }
  return { points, forward, top: Math.max(...points.map((p) => p.height)) };
})();

/** Metres of the lap that the loop takes. The way round it is longer. */
export const LOOP_LENGTH = cfg.approach * 2 + profile.forward;
export const LOOP_TOP = profile.top;

/** Where the car really is, and which way it points, while the simulation sees a flat road. */
export interface LoopFrame { position: Vec; forward: Vec; right: Vec; up: Vec }

export interface LoopBase { x: number; y: number; z: number; tx: number; tz: number; rx: number; rz: number }

const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
const minus = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const unit = (v: Vec): Vec => {
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
};

/** A loop on a straight, level piece of road that starts at `base` and is `length` metres long. */
export class Loop {
  /** How much longer the way round is than the piece of the lap it stands on. */
  readonly stretch: number;

  constructor(private readonly base: LoopBase, length: number) {
    this.stretch = (cfg.approach * 2 + cfg.round) / length;
  }

  /** `along` is metres of the lap since the start of the loop, `side` metres right of the middle. */
  point(along: number, side: number): Vec {
    const { base } = this;
    const s = along * this.stretch;
    const u = (s - cfg.approach) / cfg.round;
    let forward = s;
    let height = 0;
    if (u >= 1) forward = s - cfg.round + profile.forward;
    else if (u > 0) {
      const i = Math.min(STEPS - 1, Math.floor(u * STEPS));
      const [a, b] = [profile.points[i], profile.points[i + 1]];
      const t = u * STEPS - i;
      forward = cfg.approach + lerp(a.forward, b.forward, t);
      height = lerp(a.height, b.height, t);
    }
    // The way up is on the left and the way down on the right
    const end = cfg.approach * 2 + cfg.round - s;
    const near = smoothstep(0, cfg.approach, Math.min(s, end));
    const shift = cfg.apart * near * (2 * smoothstep(0.1, 0.9, u) - 1);
    const lateral = shift + side * lerp(1, cfg.squeeze, near);
    return {
      x: base.x + base.tx * forward + base.rx * lateral,
      y: base.y + height,
      z: base.z + base.tz * forward + base.rz * lateral,
    };
  }

  frame(along: number, side: number): LoopFrame {
    const forward = unit(minus(this.point(along + 0.25, side), this.point(along - 0.25, side)));
    const right = unit(minus(this.point(along, side + 0.5), this.point(along, side - 0.5)));
    const up = unit({
      x: right.y * forward.z - right.z * forward.y,
      y: right.z * forward.x - right.x * forward.z,
      z: right.x * forward.y - right.y * forward.x,
    });
    return { position: this.point(along, side), forward, right, up };
  }

  /** How sharply the road bends here, as 1 / radius: `up` towards the middle of the loop, `right` to the side. */
  bend(along: number, side: number): { up: number; right: number } {
    const reach = 0.6;
    const { up, right } = this.frame(along, side);
    const turn = minus(this.frame(along + reach, side).forward, this.frame(along - reach, side).forward);
    const distance = 2 * reach * this.stretch;
    return { up: dot(turn, up) / distance, right: dot(turn, right) / distance };
  }
}
