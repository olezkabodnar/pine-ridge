import {
  IcosahedronGeometry, InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3, type Object3D,
} from 'three';

import { smoothstep } from '../core/math';

interface Puff { position: Vector3; velocity: Vector3; age: number; life: number; size: number }

/** A fixed number of low-poly smoke puffs that drift, grow and shrink away. */
export class SmokePool {
  private readonly mesh: InstancedMesh;
  private readonly puffs: Puff[] = [];
  private readonly matrix = new Matrix4();
  private readonly noRotation = new Quaternion();
  private readonly scale = new Vector3();

  constructor(scene: Object3D, private readonly max: number, color: number, opacity: number) {
    this.mesh = new InstancedMesh(
      new IcosahedronGeometry(1, 1),
      new MeshLambertMaterial({ color, transparent: true, opacity, depthWrite: false }),
      max,
    );
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }

  clear(): void {
    this.puffs.length = this.mesh.count = 0;
  }

  emit(position: Vector3, velocity: Vector3, size: number, life: number): void {
    if (this.puffs.length < this.max) this.puffs.push({ position, velocity, size, life, age: 0 });
  }

  /** Puffs shrink away as they near `eye`, the camera, so smoke never blocks the view. */
  update(eye: Vector3, dt: number): void {
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.puffs[i] = this.puffs[this.puffs.length - 1];
        this.puffs.pop();
        continue;
      }
      p.position.addScaledVector(p.velocity, dt);
    }
    this.puffs.forEach((p, i) => {
      const t = p.age / p.life;
      const clear = smoothstep(2.5, 5.5, p.position.distanceTo(eye));
      this.scale.setScalar(Math.max(0.001, clear) * p.size * Math.min(1, 0.3 + t * 2.5) * Math.min(1, (1 - t) * 2));
      this.mesh.setMatrixAt(i, this.matrix.compose(p.position, this.noRotation, this.scale));
    });
    this.mesh.count = this.puffs.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
