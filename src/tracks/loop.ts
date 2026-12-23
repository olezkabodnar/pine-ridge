import { stuntConfig } from '../config/stunts';
import { smoothstep } from '../core/math';
import type { Vec } from '../physics/tilt';

const cfg = stuntConfig.loop;
const CIRCLE = 2 * Math.PI * cfg.radius;
/** How much longer the way round the loop is than the piece of the lap it stands on. */
export const LOOP_STRETCH = (cfg.length + CIRCLE) / cfg.length;

/** Where the car really is, and which way it points, while the simulation sees a flat road. */
export interface LoopFrame { position: Vec; forward: Vec; right: Vec; up: Vec }

export interface LoopBase { x: number; y: number; z: number; tx: number; tz: number; rx: number; rz: number }

const unit = (a: Vec, b: Vec): Vec => {
  const v = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
  const length = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / length, y: v.y / length, z: v.z / length };
};

/** A loop on a straight, level piece of road that starts at `base`. */
export class Loop {
  constructor(private readonly base: LoopBase) {}

  /** `along` is metres of the lap since the start of the loop, `side` metres right of the middle. */
  point(along: number, side: number): Vec {
    const { base } = this;
    const half = cfg.length / 2;
    const s = along * LOOP_STRETCH;
    const angle = Math.min(2 * Math.PI, Math.max(0, (s - half) / cfg.radius));
    const straight = s < half ? s : Math.max(half, s - CIRCLE);
    const near = smoothstep(0, cfg.spread, straight < half || angle < Math.PI * 2 ? straight : cfg.length - straight);
    const shift = s < half ? -cfg.apart * near : angle < 2 * Math.PI ? cfg.apart * (angle / Math.PI - 1) : cfg.apart * near;
    const lateral = shift + side * (1 + (cfg.squeeze - 1) * near);
    const forward = straight + Math.sin(angle) * cfg.radius;
    return {
      x: base.x + base.tx * forward + base.rx * lateral,
      y: base.y + (1 - Math.cos(angle)) * cfg.radius,
      z: base.z + base.tz * forward + base.rz * lateral,
    };
  }

  frame(along: number, side: number): LoopFrame {
    const forward = unit(this.point(along - 0.25, side), this.point(along + 0.25, side));
    const right = unit(this.point(along, side - 0.5), this.point(along, side + 0.5));
    const up = unit({ x: 0, y: 0, z: 0 }, {
      x: right.y * forward.z - right.z * forward.y,
      y: right.z * forward.x - right.x * forward.z,
      z: right.x * forward.y - right.y * forward.x,
    });
    return { position: this.point(along, side), forward, right, up };
  }
}
