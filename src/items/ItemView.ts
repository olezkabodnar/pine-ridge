import {
  AdditiveBlending, BoxGeometry, BufferAttribute, CanvasTexture, CircleGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, InstancedMesh, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Object3D, SphereGeometry, SRGBColorSpace, Vector3, type Scene,
} from 'three';
import { BOX_KINDS, itemConfig, type BoxKind } from '../config/items';
import { merge, paint } from '../core/geometry';
import { mod, smoothstep } from '../core/math';
import type { TrackPath } from '../tracks/TrackPath';
import { SmokePool } from '../vehicles/SmokePool';
import type { ItemField } from './ItemField';

export interface CarPlace { x: number; z: number; progress: number }

/** How long the ring of an EMP takes to spread. */
const PULSE_TIME = 0.7;

const BOX_LOOKS: Record<BoxKind, { face: string; text: string; sign: string; glow: number }> = {
  yellow: { face: '#ecb73c', text: '#22242a', sign: '?', glow: 0x6b4a08 },
  blue: { face: '#2a86c8', text: '#ffffff', sign: 'x2', glow: 0x0c3f6e },
  red: { face: '#d03a2c', text: '#ffffff', sign: '!', glow: 0x6b1008 },
};

/** Draws item boxes, traps, rockets and EMP rings. */
export class ItemView {
  private readonly group = new Group();
  private readonly boxes = {} as Record<BoxKind, InstancedMesh>;
  private readonly traps = new Map<string, Object3D>();
  private readonly pulses = new Map<string, Object3D>();
  private readonly rockets = new Map<string, Object3D>();
  private readonly smoke: SmokePool;
  private readonly oilGeometry = oilGeometry();
  private readonly oilMaterial = new MeshBasicMaterial({
    vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16,
  });
  private readonly rocketGeometry = rocketGeometry();
  private readonly rocketMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.5 });
  private readonly mineGeometry = mineGeometry();
  private readonly mineLight = new SphereGeometry(0.24, 8, 6).translate(0, 0.5, 0);
  private readonly mineLightMaterial = new MeshBasicMaterial({ toneMapped: false });
  private readonly pulseGeometry = new CylinderGeometry(1, 1, 1, 48, 1, true);
  private readonly item = new Object3D();
  private time = 0;

  constructor(scene: Scene, public path: TrackPath) {
    const cube = new BoxGeometry(1.25, 1.25, 1.25);
    for (const kind of BOX_KINDS) {
      const { face, text, sign, glow } = BOX_LOOKS[kind];
      const count = itemConfig.rows.flat().filter(([, , k = 'yellow']) => k === kind).length;
      const material = new MeshStandardMaterial({ map: boxTexture(face, text, sign), roughness: 0.4, emissive: glow, emissiveIntensity: 0.6 });
      const mesh = new InstancedMesh(cube, material, count);
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      this.boxes[kind] = mesh;
      this.group.add(mesh);
    }
    this.group.visible = false;
    scene.add(this.group);
    this.smoke = new SmokePool(scene, 120, 0xe8b98a, 0.45);
  }

  hide(): void {
    this.group.visible = false;
    this.smoke.clear();
    this.sync(this.traps, new Map(), () => new Object3D());
    this.sync(this.pulses, new Map(), () => new Object3D());
    this.sync(this.rockets, new Map(), () => new Object3D());
  }

  /** `locate` finds a player's car, to draw rockets homing in on it. */
  update(field: ItemField, locate: (id: string) => CarPlace | null, eye: Vector3, dt: number): void {
    this.group.visible = true;
    this.time += dt;

    const shown: Record<BoxKind, number> = { yellow: 0, blue: 0, red: 0 };
    field.boxes.forEach((b, i) => {
      // Boxes pop back up instead of appearing suddenly
      const scale = 1 - smoothstep(0, 0.3, b.returnsIn);
      this.item.position.set(b.x, b.y + 1.15 + Math.sin(this.time * 2.4 + i) * 0.12, b.z);
      this.item.rotation.set(0.35, this.time * 1.3 + i, 0);
      this.item.scale.setScalar(Math.max(0.001, scale));
      this.item.updateMatrix();
      this.boxes[b.kind].setMatrixAt(shown[b.kind]++, this.item.matrix);
    });
    for (const kind of BOX_KINDS) this.boxes[kind].instanceMatrix.needsUpdate = true;

    this.mineLightMaterial.color.set(this.time % 0.7 < 0.35 ? 0xff3020 : 0x4a0c08);
    this.sync(this.traps, field.traps, (trap) => {
      const mesh = trap.kind === 'oil' ? new Mesh(this.oilGeometry, this.oilMaterial) : new Mesh(this.mineGeometry, this.rocketMaterial);
      if (trap.kind === 'mine') {
        mesh.castShadow = true;
        mesh.add(new Mesh(this.mineLight, this.mineLightMaterial));
      }
      const at = this.path.project(trap.x, trap.z);
      const loop = this.path.loopFrame(at);
      mesh.position.set(trap.x, at.height + 0.03, trap.z);
      mesh.rotation.y = trap.x;
      if (loop) {
        const { position: p, up } = loop;
        mesh.position.set(p.x + up.x * 0.05, p.y + up.y * 0.05, p.z + up.z * 0.05);
        mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(up.x, up.y, up.z));
      }
      return mesh;
    });

    const visible = new Map([...field.pulses].filter(([, p]) => p.age < PULSE_TIME));
    this.sync(this.pulses, visible, (pulse) => {
      const mesh = new Mesh(this.pulseGeometry, new MeshBasicMaterial({
        color: 0x59c8ff, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false,
      }));
      mesh.position.set(pulse.x, this.path.project(pulse.x, pulse.z).height + 0.6, pulse.z);
      return mesh;
    });
    for (const [id, pulse] of visible) {
      const mesh = this.pulses.get(id) as Mesh<CylinderGeometry, MeshBasicMaterial>;
      const t = pulse.age / PULSE_TIME;
      const size = 1 + itemConfig.empRadius * (1 - (1 - t) ** 2);
      mesh.scale.set(size, 1.6, size);
      mesh.material.opacity = 0.75 * (1 - t);
    }

    this.sync(this.rockets, field.rockets, () => {
      const mesh = new Mesh(this.rocketGeometry, this.rocketMaterial);
      mesh.castShadow = true;
      return mesh;
    });
    for (const [id, rocket] of field.rockets) {
      const mesh = this.rockets.get(id)!;
      const target = locate(rocket.target);
      const progress = target ? Math.min(rocket.progress, target.progress) : rocket.progress;
      const lateral = rocket.side * Math.exp(-2 * rocket.age);
      const loop = this.path.loopFrame({ distance: mod(progress, this.path.length), lateral });
      if (loop) {
        const { position, up, forward } = loop;
        mesh.position.set(position.x + up.x * 0.8, position.y + up.y * 0.8, position.z + up.z * 0.8);
        mesh.lookAt(mesh.position.clone().add(forward));
        this.smoke.emit(mesh.position.clone(), new Vector3(), 0.4, 0.5);
        continue;
      }
      const p = this.path.pointAt(progress, lateral);
      // Follow the road, then swerve into the target at the end
      const pull = target ? smoothstep(30, 3, target.progress - progress) : 0;
      const before = mesh.position.clone();
      mesh.position.set(p.x + ((target?.x ?? 0) - p.x) * pull, p.y + 0.8, p.z + ((target?.z ?? 0) - p.z) * pull);
      const [dx, dz] = [mesh.position.x - before.x, mesh.position.z - before.z];
      mesh.rotation.set(0, 0, 0);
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

function boxTexture(face: string, text: string, sign: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#22242a';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = face;
  ctx.fillRect(9, 9, 110, 110);
  ctx.fillStyle = text;
  ctx.font = "bold 92px Bahnschrift, 'Arial Narrow', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(sign, 64, 70, 100);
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

function mineGeometry() {
  const spikes = Array.from({ length: 8 }, (_, i) =>
    paint(new ConeGeometry(0.1, 0.4, 5).rotateX(Math.PI / 2).translate(0, 0.22, 0.85).rotateY((i * Math.PI) / 4), 0xd8d3c6));
  return merge([
    paint(new CylinderGeometry(0.5, 0.78, 0.4, 10).translate(0, 0.2, 0), 0x33363f),
    paint(new CylinderGeometry(0.8, 0.8, 0.1, 10).translate(0, 0.2, 0), 0xc7392f),
    ...spikes,
  ]);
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
