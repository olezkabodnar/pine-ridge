import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, DoubleSide, Group,
  IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, Quaternion,
  PlaneGeometry, Shape, ShapeGeometry, SRGBColorSpace, TorusGeometry, Vector3,
} from 'three';
import { merge, paint } from '../core/geometry';
import { createRandom, lerp, mod } from '../core/math';
import type { Terrain } from './terrain';
import type { TrackPath } from './TrackPath';

const flat = () => new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) =>
  paint(new BoxGeometry(w, h, d).translate(x, y, z), color);

function pine(): BufferGeometry {
  const layers = [[2.3, 3.2, 2.7, 0x3d5f3a], [1.8, 2.8, 4.5, 0x466b3f], [1.25, 2.4, 6.1, 0x507646], [0.7, 1.7, 7.5, 0x5b814d]];
  return merge([
    paint(new CylinderGeometry(0.22, 0.34, 1.8, 6).translate(0, 0.7, 0), 0x6b4a35),
    ...layers.map(([r, h, y, color], i) => paint(new ConeGeometry(r, h, 7).rotateY(i * 0.7).translate(0, y, 0), color)),
  ]);
}

function broadleaf(): BufferGeometry {
  const leaf = (r: number, x: number, y: number, z: number, color: number) =>
    paint(new IcosahedronGeometry(r, 1).scale(1, 0.85, 1).translate(x, y, z), color);
  return merge([
    paint(new CylinderGeometry(0.22, 0.38, 3, 6).translate(0, 1.3, 0), 0x74533b),
    leaf(1.9, 0, 4, 0, 0xc08a3a),
    leaf(1.35, 1.25, 3.5, 0.5, 0xb0762f),
    leaf(1.25, -1, 3.4, -0.8, 0xcb9a48),
  ]);
}

/** Things that must not have trees growing through them. */
interface KeepOut { x: number; z: number; radius: number }

function scatter(
  terrain: Terrain, geometry: BufferGeometry, count: number, seed: number, keepOut: KeepOut[],
  options: { near: number; far: number; minScale: number; maxScale: number; sink: number; maxHeight: number; clump: number },
): InstancedMesh {
  const random = createRandom(seed);
  const mesh = new InstancedMesh(geometry, flat(), count);
  const { minX, maxX, minZ, maxZ } = terrain.bounds;
  const item = new Object3D();
  let placed = 0;
  for (let tries = 0; tries < count * 30 && placed < count; tries++) {
    const x = lerp(minX, maxX, random());
    const z = lerp(minZ, maxZ, random());
    if (Math.sin(x * 0.035 + seed) * Math.cos(z * 0.041) < options.clump * (random() * 2 - 1.2)) continue;
    const d = terrain.distanceToTrack(x, z);
    if (d < options.near || d > options.far) continue;
    if (keepOut.some((k) => Math.hypot(k.x - x, k.z - z) < k.radius)) continue;
    const y = terrain.heightAt(x, z);
    if (y > options.maxHeight) continue;
    const scale = lerp(options.minScale, options.maxScale, random());
    item.position.set(x, y - options.sink, z);
    item.rotation.y = random() * Math.PI * 2;
    item.scale.set(scale, scale * lerp(0.85, 1.2, random()), scale);
    item.updateMatrix();
    mesh.setMatrixAt(placed, item.matrix);
    mesh.setColorAt(placed, new Color().setScalar(lerp(0.8, 1.15, random())));
    placed++;
  }
  mesh.count = placed;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

/** Local -Z faces the oncoming driver. */
function pitSign(text: string): Group {
  const group = new Group();
  const frame = new Mesh(
    merge([
      box(2.7, 1.3, 0.1, 0, 3, 0, 0x2f7f9f),
      box(0.12, 3.2, 0.12, -1, 1.2, 0.08, 0x3a3d45),
      box(0.12, 3.2, 0.12, 1, 1.2, 0.08, 0x3a3d45),
    ]),
    flat(),
  );
  frame.castShadow = true;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 112;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#2f7f9f';
  ctx.fillRect(0, 0, 256, 112);
  ctx.fillStyle = '#f6efe0';
  ctx.font = "bold 84px Bahnschrift, 'Arial Narrow', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 60, 240);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const face = new Mesh(new PlaneGeometry(2.5, 1.1).rotateY(Math.PI), new MeshStandardMaterial({ map: texture, roughness: 0.9 }));
  face.position.set(0, 3, -0.06);
  group.add(frame, face);
  return group;
}

/** `span` is the distance from the centre line to each tower. */
function gantry(span: number): Group {
  const group = new Group();
  const parts: BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    for (const dz of [-0.45, 0.45]) parts.push(box(0.2, 7, 0.2, side * span, 3.5, dz, 0x33363d));
    for (let i = 0; i < 6; i++) parts.push(box(0.1, 0.1, 0.9, side * span, 0.8 + i, 0, 0x565b64));
    parts.push(box(0.9, 0.5, 1.6, side * span, 0.25, 0, 0xb9b4a8));
  }
  parts.push(box(span * 2 + 0.4, 1.5, 0.9, 0, 6.4, 0, 0xc7392f));
  parts.push(box(span * 2 + 0.4, 0.14, 1, 0, 7.2, 0, 0x33363d));
  // Chequered band on both faces
  const size = 0.375;
  const columns = Math.floor((span * 1.5) / size);
  for (const face of [-1, 1]) {
    for (let c = 0; c < columns; c++) {
      for (let r = 0; r < 2; r++) {
        parts.push(box(size, size, 0.04, (c - (columns - 1) / 2) * size, 6.21 + r * size, face * 0.47, (c + r) % 2 ? 0xf2efe6 : 0x22242a));
      }
    }
  }
  const mesh = new Mesh(merge(parts), flat());
  mesh.castShadow = true;
  group.add(mesh);
  return group;
}

/** Seats face local -X. */
function grandstand(length: number): Group {
  const group = new Group();
  const rows = 7;
  const parts: BufferGeometry[] = [];
  for (let r = 0; r < rows; r++) {
    const h = 1 + r * 0.6;
    parts.push(box(1, h + 3, length, r, h / 2 - 1.5, 0, r % 2 ? 0xb8b2a6 : 0xaaa498));
    parts.push(box(0.4, 0.12, length - 1, r + 0.2, h + 0.3, 0, 0x2f6f8f));
  }
  for (let i = 0; i <= 6; i++) {
    const z = ((i / 6) - 0.5) * (length - 0.6);
    parts.push(box(0.18, 9, 0.18, rows - 0.2, 4.5, z, 0x3a3d45));
    parts.push(paint(new BoxGeometry(8.4, 0.16, 0.16).rotateZ(0.1).translate(3, 8.75, z), 0x3a3d45));
  }
  parts.push(paint(new BoxGeometry(9, 0.14, length + 1).rotateZ(0.1).translate(3, 8.95, 0), 0xc7392f));
  const mesh = new Mesh(merge(parts), flat());
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);

  const random = createRandom(5);
  const person = merge([
    paint(new BoxGeometry(0.42, 0.62, 0.34).translate(0, 0.31, 0), 0xffffff),
    paint(new IcosahedronGeometry(0.17, 0).translate(0, 0.8, 0), 0xe3b894),
  ]);
  const shirts = [0xc7392f, 0x2f6f8f, 0xe9c46a, 0xf2efe6, 0x4b8b5a, 0x3a3d45, 0xe08a3c];
  const seats = Math.floor((length - 2) / 0.62);
  const crowd = new InstancedMesh(person, flat(), rows * seats);
  const matrix = new Matrix4();
  let n = 0;
  for (let r = 0; r < rows; r++) {
    for (let s = 0; s < seats; s++) {
      if (random() < 0.28) continue;
      matrix.makeTranslation(r + 0.15, 1 + r * 0.6 + 0.35, -length / 2 + 1.2 + s * 0.62);
      crowd.setMatrixAt(n, matrix);
      crowd.setColorAt(n, new Color(shirts[Math.floor(random() * shirts.length)]));
      n++;
    }
  }
  crowd.count = n;
  group.add(crowd);
  return group;
}

/** Garages open towards local +X. */
function pitBuilding(length: number): Mesh {
  const bays = 6;
  const bay = length / bays;
  const parts = [
    box(9, 8, length, 0, 0, 0, 0xe4ded0),
    box(8, 3, length * 0.7, -0.5, 5.4, 0, 0xcfc8b9),
    box(10.5, 0.3, length + 1, 0.6, 4.1, 0, 0x3a3d45),
    box(8.6, 0.25, length * 0.7 + 0.6, -0.5, 7, 0, 0xc7392f),
    box(0.1, 1.5, length * 0.66, 3.55, 5.6, 0, 0x34505f),
  ];
  for (let i = 0; i < bays; i++) {
    const z = (i - (bays - 1) / 2) * bay;
    parts.push(box(0.1, 3, bay * 0.74, 4.5, 1.5, z, 0x2b2e35));
    parts.push(box(0.12, 0.4, bay * 0.74, 4.52, 3.3, z, i % 2 ? 0xc7392f : 0x2f6f8f));
    parts.push(box(0.14, 1.7, 0.08, 3.6, 5.6, z * 0.66 + 1, 0xe4ded0));
  }
  const mesh = new Mesh(merge(parts), flat());
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Arrow boards on the outside of corners. Local +Z faces the oncoming driver. */
function chevronBoards(path: TrackPath): Group {
  const group = new Group();
  const arrow = new Shape();
  arrow.moveTo(-0.45, 0.6).lineTo(0.05, 0.6).lineTo(0.5, 0).lineTo(0.05, -0.6).lineTo(-0.45, -0.6).lineTo(0, 0);
  const board = merge([
    box(1.7, 1.6, 0.08, 0, 1.75, 0, 0xc7392f),
    box(0.1, 2, 0.1, -0.6, 0.6, -0.08, 0x3a3d45),
    box(0.1, 2, 0.1, 0.6, 0.6, -0.08, 0x3a3d45),
    paint(new ShapeGeometry(arrow).translate(0, 1.75, 0.06), 0xf6f3ea),
  ]);
  const material = flat();
  material.side = DoubleSide;
  for (let i = 0; i < path.samples.length; i += 7) {
    const s = path.at(i);
    if (Math.abs(s.curvature) < 1 / 85) continue;
    const bend = Math.sign(s.curvature);
    const offset = -bend * (path.config.barrierOffset + 1.4);
    const mesh = new Mesh(board, material);
    mesh.position.set(s.x + s.rx * offset, s.y, s.z + s.rz * offset);
    mesh.rotation.y = Math.atan2(-s.tx, -s.tz) - bend * 0.35;
    // The arrow is drawn pointing to the driver's right.
    if (bend < 0) mesh.rotation.z = Math.PI;
    if (bend < 0) mesh.position.y += 3.5;
    mesh.castShadow = true;
    group.add(mesh);
  }
  return group;
}

/** Stacks of tyres in front of the barrier on the outside of tight corners. */
function tyreWalls(path: TrackPath): InstancedMesh {
  const spots: { x: number; y: number; z: number; color: number }[] = [];
  path.samples.forEach((s, i) => {
    if (Math.abs(s.curvature) < 1 / 48) return;
    const offset = -Math.sign(s.curvature) * (path.config.barrierOffset + 0.75);
    for (let k = 0; k < 2; k++) {
      const x = s.x + s.rx * offset + s.tx * k;
      const z = s.z + s.rz * offset + s.tz * k;
      for (let level = 0; level < 4; level++) {
        spots.push({ x, z, y: s.y + 0.16 + level * 0.3, color: (Math.floor(i / 2) + level) % 4 === 0 ? 0xe8e4da : 0x2c2d31 });
      }
    }
  });
  const tyre = new TorusGeometry(0.33, 0.16, 5, 9).rotateX(Math.PI / 2);
  const mesh = new InstancedMesh(tyre, new MeshStandardMaterial({ flatShading: true, roughness: 0.95 }), spots.length);
  const matrix = new Matrix4();
  spots.forEach((s, i) => {
    mesh.setMatrixAt(i, matrix.makeTranslation(s.x, s.y, s.z));
    mesh.setColorAt(i, new Color(s.color));
  });
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

function clouds(cx: number, cz: number): InstancedMesh {
  const random = createRandom(99);
  const puffs = 90;
  const mesh = new InstancedMesh(
    new IcosahedronGeometry(1, 1), new MeshBasicMaterial({ color: 0xfff1e0, fog: false, transparent: true, opacity: 0.85 }), puffs,
  );
  const matrix = new Matrix4();
  for (let i = 0; i < puffs; i++) {
    const cloud = Math.floor(i / 6);
    const angle = cloud * 2.4;
    const distance = 520 + mod(cloud * 137, 420);
    const size = 22 + random() * 26;
    matrix.compose(
      new Vector3(
        cx + Math.cos(angle) * distance + (random() - 0.5) * 110,
        250 + mod(cloud * 53, 110) + random() * 10,
        cz + Math.sin(angle) * distance + (random() - 0.5) * 60,
      ),
      new Quaternion(),
      new Vector3(size * 1.6, size * 0.45, size),
    );
    mesh.setMatrixAt(i, matrix);
  }
  mesh.frustumCulled = false;
  return mesh;
}

export function createScenery(path: TrackPath, terrain: Terrain): Group {
  const group = new Group();
  const { barrierOffset, pit } = path.config;
  const keepOut: KeepOut[] = [];

  /** Puts an object beside the track, turned to match the direction of travel. */
  const place = (object: Object3D, distance: number, offset: number, radius: number) => {
    const s = path.at(Math.round(distance / path.spacing));
    object.position.set(s.x + s.rx * offset, s.y, s.z + s.rz * offset);
    object.rotation.y = Math.atan2(s.tx, s.tz);
    if (radius) keepOut.push({ x: object.position.x, z: object.position.z, radius });
    group.add(object);
  };
  // Local +X is the driver's left, so the stand on the left faces -X.
  place(gantry(barrierOffset + 1), 0, 0, 0);
  place(pitSign('PIT'), pit.laneFrom, barrierOffset + 2, 6);
  place(pitSign('REPAIR'), pit.boxFrom + 6, barrierOffset + 2, 0);
  place(grandstand(44), 10, -(barrierOffset + 5), 32);
  place(grandstand(30), 62, -(barrierOffset + 5), 24);
  place(pitBuilding(52), 0, barrierOffset + 11, 34);

  group.add(chevronBoards(path), tyreWalls(path), clouds(170, 0));
  group.add(
    scatter(terrain, pine(), 1500, 3, keepOut, { near: 21, far: 330, minScale: 0.8, maxScale: 1.7, sink: 0.3, maxHeight: 75, clump: 0.7 }),
    scatter(terrain, broadleaf(), 260, 11, keepOut, { near: 20, far: 130, minScale: 0.8, maxScale: 1.4, sink: 0.3, maxHeight: 40, clump: 0.5 }),
    scatter(terrain, paint(new DodecahedronGeometry(1).scale(1.2, 0.7, 1), 0x968d80), 240, 17, keepOut, { near: 19, far: 300, minScale: 0.4, maxScale: 2.2, sink: 0.2, maxHeight: 120, clump: 1 }),
  );
  return group;
}
