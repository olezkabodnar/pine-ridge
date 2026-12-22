import { Box3, Group, Mesh, Vector3, type Object3D, type Scene } from 'three';
import type { CarState } from '../physics/carPhysics';
import type { TrackPath } from '../tracks/TrackPath';

const GRAVITY = 14;
const MAX_PIECES = 12;

interface Piece { object: Group; velocity: Vector3; spin: Vector3; radius: number; resting: boolean }

/** Parts that have come off the car. They tumble to a stop and are only for show. */
export class Debris {
  readonly pieces: Piece[] = [];

  constructor(private readonly scene: Scene, private readonly path: TrackPath) {}

  clear(): void {
    while (this.pieces.length) this.removeOldest();
  }

  /** Throws a copy of `part` from where it is now. */
  add(part: Object3D, car: CarState): void {
    if (this.pieces.length >= MAX_PIECES) this.removeOldest();
    part.updateWorldMatrix(true, true);
    const bounds = new Box3().setFromObject(part);
    const centre = bounds.getCenter(new Vector3());
    const size = bounds.getSize(new Vector3());

    // Put the pivot in the middle of the part, so it tumbles around itself.
    const object = new Group();
    object.position.copy(centre);
    part.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      // Copied, because repairing the car also reshapes the original.
      const mesh = new Mesh(o.geometry.clone().applyMatrix4(o.matrixWorld), o.material);
      mesh.geometry.translate(-centre.x, -centre.y, -centre.z);
      mesh.castShadow = true;
      object.add(mesh);
    });
    this.scene.add(object);

    const random = (range: number) => (Math.random() - 0.5) * range;
    this.pieces.push({
      object,
      velocity: new Vector3(car.vx * 0.6 + random(3), 3 + Math.random() * 2, car.vz * 0.6 + random(3)),
      spin: new Vector3(random(12), random(8), random(12)),
      radius: Math.max(0.07, Math.min(size.x, size.y, size.z) / 2),
      resting: false,
    });
  }

  update(dt: number): void {
    for (const p of this.pieces) {
      if (p.resting) continue;
      const { position, rotation } = p.object;
      p.velocity.y -= GRAVITY * dt;
      position.addScaledVector(p.velocity, dt);
      rotation.set(rotation.x + p.spin.x * dt, rotation.y + p.spin.y * dt, rotation.z + p.spin.z * dt);

      const ground = this.path.project(position.x, position.z).height + p.radius;
      if (position.y > ground) continue;
      position.y = ground;
      p.velocity.set(p.velocity.x * 0.6, Math.abs(p.velocity.y) * 0.35, p.velocity.z * 0.6);
      p.spin.multiplyScalar(0.55);
      if (p.velocity.length() < 0.7) {
        p.resting = true;
        rotation.x = Math.round(rotation.x / Math.PI) * Math.PI;
        rotation.z = Math.round(rotation.z / Math.PI) * Math.PI;
      }
    }
  }

  private removeOldest(): void {
    const piece = this.pieces.shift();
    if (!piece) return;
    this.scene.remove(piece.object);
    piece.object.traverse((o) => o instanceof Mesh && o.geometry.dispose());
  }
}
