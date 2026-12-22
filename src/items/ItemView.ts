import {
  BoxGeometry, BufferAttribute, CanvasTexture, CircleGeometry, ConeGeometry, CylinderGeometry, Group, InstancedMesh, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, SRGBColorSpace, Vector3, type Scene,
} from 'three';
import { TRACKS } from '../config/track';
import { itemConfig } from '../config/items';
import { merge, paint } from '../core/geometry';
import { smoothstep } from '../core/math';
import type { TrackPath } from '../tracks/TrackPath';
import { SmokePool } from '../vehicles/SmokePool';
import type { ItemField } from './ItemField';

export interface CarPlace { x: number; z: number; progress: number }

/** Draws item boxes, oil slicks and rockets. */
export class ItemView {
  private readonly group = new Group();
  private readonly boxes: InstancedMesh;
  private readonly oils = new Map<string, Object3D>();
  private readonly rockets = new Map<string, Object3D>();
  private readonly smoke: SmokePool;
  private readonly oilGeometry = oilGeometry();
  private readonly oilMaterial = new MeshBasicMaterial({
    vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16,
  });
  private readonly rocketGeometry = rocketGeometry();
  private readonly rocketMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5 });
  private readonly item = new Object3D();
  private time = 0;

  constructor(scene: Scene, public path: TrackPath) {
    const count = Math.max(...TRACKS.map((t) => t.itemRows.length)) * itemConfig.lanes.length;
    const material = new MeshStandardMaterial({ map: boxTexture(), roughness: 0.4, emissive: 0x6b4a08, emissiveIntensity: 0.6 });
    this.boxes = new InstancedMesh(new BoxGeometry(1.25, 1.25, 1.25), material, count);
    this.boxes.castShadow = true;
    this.boxes.frustumCulled = false;
    this.group.add(this.boxes);
    this.group.visible = false;
    scene.add(this.group);
    this.smoke = new SmokePool(scene, 120, 0xe8b98a, 0.45);
  }

  hide(): void {
    this.group.visible = false;
    this.smoke.clear();
    this.sync(this.oils, new Map(), () => new Object3D());
    this.sync(this.rockets, new Map(), () => new Object3D());
  }

  /** `locate` finds a player's car, to draw rockets homing in on it. */
  update(field: ItemField, locate: (id: string) => CarPlace | null, eye: Vector3, dt: number): void {
    this.group.visible = true;
    this.time += dt;

    this.boxes.count = field.boxes.length;
    field.boxes.forEach((b, i) => {
      // Boxes pop back up instead of appearing suddenly
      const scale = 1 - smoothstep(0, 0.3, b.returnsIn);
      this.item.position.set(b.x, b.y + 1.15 + Math.sin(this.time * 2.4 + i) * 0.12, b.z);
      this.item.rotation.set(0.35, this.time * 1.3 + i, 0);
      this.item.scale.setScalar(Math.max(0.001, scale));
      this.item.updateMatrix();
      this.boxes.setMatrixAt(i, this.item.matrix);
    });
    this.boxes.instanceMatrix.needsUpdate = true;

    this.sync(this.oils, field.oils, (oil) => {
      const mesh = new Mesh(this.oilGeometry, this.oilMaterial);
      mesh.position.set(oil.x, this.path.project(oil.x, oil.z).height + 0.03, oil.z);
      mesh.rotation.y = oil.x;
      return mesh;
    });

    this.sync(this.rockets, field.rockets, () => {
      const mesh = new Mesh(this.rocketGeometry, this.rocketMaterial);
      mesh.castShadow = true;
      return mesh;
    });
    for (const [id, rocket] of field.rockets) {
      const mesh = this.rockets.get(id)!;
      const target = locate(rocket.target);
      const progress = target ? Math.min(rocket.progress, target.progress) : rocket.progress;
      const p = this.path.pointAt(progress, rocket.side * Math.exp(-2 * rocket.age));
      // Follow the road, then swerve into the target at the end
      const pull = target ? smoothstep(30, 3, target.progress - progress) : 0;
      const before = mesh.position.clone();
      mesh.position.set(p.x + ((target?.x ?? 0) - p.x) * pull, p.y + 0.8, p.z + ((target?.z ?? 0) - p.z) * pull);
      const [dx, dz] = [mesh.position.x - before.x, mesh.position.z - before.z];
      mesh.rotation.y = rocket.age > 0.05 && Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : Math.atan2(p.tx, p.tz);
      this.smoke.emit(mesh.position.clone(), new Vector3(0, 0.4, 0), 0.4, 0.5);
    }
    this.smoke.update(eye, dt);
  }

  burst(x: number, y: number, z: number): void {
    for (let i = 0; i < 16; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 2 + Math.random() * 5;
      this.smoke.emit(
        new Vector3(x, y + 0.7, z),
        new Vector3(Math.cos(angle) * speed, 1 + Math.random() * 4, Math.sin(angle) * speed),
        0.5 + Math.random() * 0.6,
        0.5 + Math.random() * 0.5,
      );
    }
  }

  /** Adds and removes objects so that `shown` matches `wanted`. */
  private sync<T>(shown: Map<string, Object3D>, wanted: ReadonlyMap<string, T>, create: (value: T) => Object3D): void {
    for (const [id, object] of shown) {
      if (wanted.has(id)) continue;
      this.group.remove(object);
      shown.delete(id);
    }
    for (const [id, value] of wanted) {
      if (shown.has(id)) continue;
      const object = create(value);
      shown.set(id, object);
      this.group.add(object);
    }
  }
}

function boxTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#22242a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#ecb73c';
  ctx.fillRect(9, 9, 110, 110);
  ctx.fillStyle = '#22242a';
  ctx.font = "bold 96px Bahnschrift, 'Arial Narrow', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 64, 70);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function oilGeometry(): CircleGeometry {
  const g = new CircleGeometry(itemConfig.oilRadius - 0.4, 14);
  const position = g.getAttribute('position');
  for (let i = 1; i < position.count; i++) {
    // The last point repeats the first, so both need the same wobble.
    const wobble = 1 + 0.16 * Math.sin(((i - 1) % 14) * 2.3);
    position.setXY(i, position.getX(i) * wobble, position.getY(i) * wobble);
  }
  g.rotateX(-Math.PI / 2);
  // Black in the middle with a purple and green sheen at the edge, so it does not look like a shadow
  const colors = new Float32Array(position.count * 3);
  for (let i = 1; i < position.count; i++) colors.set(i % 3 ? [0.16, 0.04, 0.3] : [0.03, 0.26, 0.2], i * 3);
  g.setAttribute('color', new BufferAttribute(colors, 3));
  return g;
}

/** Points towards +Z. */
function rocketGeometry() {
  const fin = (angle: number) => paint(new BoxGeometry(0.05, 0.75, 0.35).rotateZ(angle).translate(0, 0, -0.55), 0x2f6f8f);
  return merge([
    paint(new CylinderGeometry(0.19, 0.19, 1.2, 8).rotateX(Math.PI / 2), 0xf1e9d8),
    paint(new ConeGeometry(0.19, 0.5, 8).rotateX(Math.PI / 2).translate(0, 0, 0.85), 0xc7392f),
    paint(new CylinderGeometry(0.2, 0.2, 0.14, 8).rotateX(Math.PI / 2).translate(0, 0, 0.3), 0xc7392f),
    paint(new ConeGeometry(0.15, 0.8, 7).rotateX(-Math.PI / 2).translate(0, 0, -1), 0xffa53c),
    fin(0),
    fin(Math.PI / 2),
  ]);
}
