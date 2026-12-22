import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Mesh, MeshBasicMaterial, Vector3, type Scene } from 'three';
import type { CarPose } from './CarView';
import { WHEEL_X, WHEEL_Z } from './carModel';
import { SmokePool } from './SmokePool';

const MAX_MARKS = 1500;
const MAX_PUFFS = 90;
const MARK_LENGTH = 0.35;
const HALF_WIDTH = 0.13;

/** Skid marks and tyre smoke for the rear wheels. */
export class TyreEffects {
  private readonly positions = new BufferAttribute(new Float32Array(MAX_MARKS * 12), 3).setUsage(DynamicDrawUsage);
  private readonly smoke: SmokePool;
  private readonly last: (Vector3 | null)[] = [null, null];
  private nextMark = 0;
  private emitTimer = 0;

  constructor(scene: Scene) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.positions);
    const index: number[] = [];
    for (let i = 0; i < MAX_MARKS; i++) index.push(...[0, 1, 2, 2, 1, 3].map((k) => i * 4 + k));
    geometry.setIndex(index);
    const marks = new Mesh(
      geometry,
      new MeshBasicMaterial({
        color: 0x141416, transparent: true, opacity: 0.42, depthWrite: false, side: 2,
        polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12,
      }),
    );
    marks.frustumCulled = false;

    this.smoke = new SmokePool(scene, MAX_PUFFS, 0xf4ede2, 0.3);
    scene.add(marks);
  }

  clear(): void {
    this.positions.array.fill(0);
    this.positions.needsUpdate = true;
    this.smoke.clear();
    this.last.fill(null);
  }

  /** `sliding` is 0 when the tyres grip and 1 in a full slide. */
  update(pose: CarPose, sliding: number, eye: Vector3, dt: number): void {
    const sin = Math.sin(pose.heading);
    const cos = Math.cos(pose.heading);
    this.emitTimer -= dt;
    const emit = sliding > 0.35 && this.emitTimer <= 0;
    if (emit) this.emitTimer = 0.03;

    [-1, 1].forEach((side, i) => {
      if (sliding < 0.2) {
        this.last[i] = null;
        return;
      }
      const wheel = new Vector3(
        pose.x - cos * side * WHEEL_X - sin * WHEEL_Z,
        pose.y + 0.02,
        pose.z + sin * side * WHEEL_X - cos * WHEEL_Z,
      );
      const from = this.last[i];
      if (!from) this.last[i] = wheel;
      else if (from.distanceTo(wheel) > MARK_LENGTH) {
        this.addMark(from, wheel);
        this.last[i] = wheel;
      }
      if (emit) {
        const drift = () => (Math.random() - 0.5) * 1.6;
        this.smoke.emit(
          wheel.clone().setY(pose.y + 0.2),
          new Vector3(drift(), 0.9 + Math.random() * 0.7, drift()),
          0.3 + sliding * 0.4,
          0.7 + Math.random() * 0.5,
        );
      }
    });
    this.smoke.update(eye, dt);
  }

  private addMark(a: Vector3, b: Vector3): void {
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const nx = (-(b.z - a.z) / len) * HALF_WIDTH;
    const nz = ((b.x - a.x) / len) * HALF_WIDTH;
    const v = this.nextMark * 4;
    this.positions.setXYZ(v, a.x - nx, a.y, a.z - nz);
    this.positions.setXYZ(v + 1, a.x + nx, a.y, a.z + nz);
    this.positions.setXYZ(v + 2, b.x - nx, b.y, b.z - nz);
    this.positions.setXYZ(v + 3, b.x + nx, b.y, b.z + nz);
    this.positions.needsUpdate = true;
    this.nextMark = (this.nextMark + 1) % MAX_MARKS;
  }
}
