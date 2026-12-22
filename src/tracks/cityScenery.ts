import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, CylinderGeometry,
  DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, RepeatWrapping, SRGBColorSpace,
  TorusGeometry,
} from 'three';
import { merge, paint } from '../core/geometry';
import { createRandom } from '../core/math';
import type { Scenery } from './scenery';
import { box, flat, glowing, longestStraight, type KeepOut } from './sceneryKit';
import type { Terrain } from './terrain';
import type { TrackPath } from './TrackPath';

const NEON = [0x22d8ff, 0xff2f9e, 0x9a5bff, 0xffb02e];
const BLOCK = 33;
/** Metres covered by one repeat of the window texture. */
const WINDOWS = { width: 24, height: 48, columns: 8, rows: 16 };

export function createCity(path: TrackPath, terrain: Terrain, keepOut: KeepOut[]): Scenery {
  const group = new Group();
  const wheel = createWheel();
  // The open block inside the first corners
  wheel.group.position.set(192, 0, 178);
  wheel.group.rotation.y = 0.75;
  keepOut.push({ x: 192, z: 178, radius: 54 });
  group.add(wheel.group, createArches(path), createLamps(path), createBillboards(path, keepOut), createBuildings(terrain, keepOut));
  return { group, update: (dt) => wheel.turn(dt) };
}

function createBuildings(terrain: Terrain, keepOut: KeepOut[]): Group {
  const random = createRandom(42);
  const walls: BufferGeometry[] = [];
  const roofs: BufferGeometry[] = [];
  const neon: BufferGeometry[] = [];
  const tints = [0xffffff, 0xc9d4ff, 0xffd9b8, 0xe5c4ff];
  const { minX, maxX, minZ, maxZ } = terrain.bounds;
  for (let gx = minX + 60; gx < maxX - 60; gx += BLOCK) {
    for (let gz = minZ + 60; gz < maxZ - 60; gz += BLOCK) {
      const w = 15 + random() * 11;
      const d = 15 + random() * 11;
      const x = gx + (random() - 0.5) * 5;
      const z = gz + (random() - 0.5) * 5;
      const distance = terrain.distanceToTrack(x, z);
      const reach = Math.hypot(w, d) / 2;
      if (distance < 21 + reach || distance > 380 || random() < 0.06) continue;
      if (keepOut.some((k) => Math.hypot(k.x - x, k.z - z) < k.radius + reach)) continue;
      // Low beside the road, towers behind
      const tall = Math.min(1, (distance - 30) / 110);
      const h = 9 + random() * 16 + tall * random() ** 1.6 * 95;
      walls.push(tower(w, h, d, x, z, tints[Math.floor(random() * tints.length)], random));
      roofs.push(box(w + 0.6, 0.8, d + 0.6, x, h, z, 0x1b1e33));
      if (h > 30) {
        roofs.push(box(w * 0.4, 3, d * 0.4, x, h + 1.8, z, 0x23263d));
        if (random() < 0.5) roofs.push(box(0.4, 12, 0.4, x, h + 8, z, 0x33364f));
      }
      if (distance > 170 || random() < 0.42) continue;
      const color = NEON[Math.floor(random() * NEON.length)];
      const [ox, oz] = [w / 2 + 0.35, d / 2 + 0.35];
      for (const s of [-1, 1]) {
        neon.push(box(w + 1, 0.4, 0.3, x, h - 0.6, z + s * oz, color), box(0.3, 0.4, d + 1, x + s * ox, h - 0.6, z, color));
        if (random() < 0.4) neon.push(box(0.35, h * 0.8, 0.35, x + s * ox, h * 0.5, z + s * oz, color));
      }
    }
  }
  const group = new Group();
  const windows = new MeshBasicMaterial({ map: windowTexture(), vertexColors: true });
  group.add(new Mesh(merge(walls), windows), new Mesh(merge(roofs), flat()), new Mesh(merge(neon), glowing()));
  return group;
}

/** A box without top or bottom, with windows at a realistic size. */
function tower(w: number, h: number, d: number, x: number, z: number, tint: number, random: () => number): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const corners = [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]];
  const base = new Color(tint);
  corners.forEach(([x0, z0], i) => {
    const [x1, z1] = corners[(i + 1) % 4];
    // Whole windows only, and a different part of the texture on each side
    const across = Math.max(1, Math.round((Math.hypot(x1 - x0, z1 - z0) / WINDOWS.width) * WINDOWS.columns));
    const up = Math.max(1, Math.round((h / WINDOWS.height) * WINDOWS.rows));
    const u0 = Math.floor(random() * WINDOWS.columns) / WINDOWS.columns;
    const v0 = Math.floor(random() * WINDOWS.rows) / WINDOWS.rows;
    const [u1, v1] = [u0 + across / WINDOWS.columns, v0 + up / WINDOWS.rows];
    const shade = base.clone().multiplyScalar(i % 2 ? 0.7 : 1);
    for (const [px, py, pz, u, v] of [
      [x0, 0, z0, u0, v0], [x1, 0, z1, u1, v0], [x1, h, z1, u1, v1],
      [x0, 0, z0, u0, v0], [x1, h, z1, u1, v1], [x0, h, z0, u0, v1],
    ]) {
      positions.push(x + px, py - 1.5 * Number(py === 0), z + pz);
      uvs.push(u, v);
      colors.push(shade.r, shade.g, shade.b);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  return g;
}

function windowTexture(): CanvasTexture {
  const random = createRandom(8);
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1a1e38';
  ctx.fillRect(0, 0, 256, 512);
  const lit = ['#ffd48a', '#ffe9bf', '#8fd0ff', '#ffb36b'];
  for (let r = 0; r < WINDOWS.rows; r++) {
    // Some floors are busier than others
    const busy = 0.18 + random() * 0.5;
    for (let c = 0; c < WINDOWS.columns; c++) {
      ctx.fillStyle = random() < busy ? lit[Math.floor(random() * lit.length)] : '#2a3054';
      ctx.fillRect(c * 32 + 6, r * 32 + 7, 20, 17);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** Neon frames over the longest straight. */
function createArches(path: TrackPath): Group {
  const group = new Group();
  const { from, to } = longestStraight(path);
  const half = path.config.barrierOffset + 1.2;
  const shape: [number, number][] = [[-half, -0.5], [-half, 5], [-half + 4, 9], [half - 4, 9], [half, 5], [half, -0.5]];
  const bars = (thickness: number, color: number) =>
    merge(
      shape.slice(1).map(([x1, y1], i) => {
        const [x0, y0] = shape[i];
        const g = new BoxGeometry(Math.hypot(x1 - x0, y1 - y0) + thickness, thickness, thickness);
        return paint(g.rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2, 0), color);
      }),
    );
  const frame = bars(0.7, 0x23263d);
  const tubes = NEON.slice(0, 3).map((c) => bars(0.24, c));
  const frameMaterial = flat();
  const tubeMaterial = glowing();
  let i = 0;
  for (let d = from + 12; d < to - 8; d += 12, i++) {
    const p = path.pointAt(d, 0);
    const arch = new Group();
    arch.position.set(p.x, p.y, p.z);
    arch.rotation.y = Math.atan2(p.tx, p.tz);
    const tube = new Mesh(tubes[Math.floor(i / 2) % 3], tubeMaterial);
    tube.position.z = -0.4;
    arch.add(new Mesh(frame, frameMaterial), tube);
    group.add(arch);
  }
  return group;
}

function createLamps(path: TrackPath): Group {
  const spots: { matrix: Matrix4; pool: Matrix4 }[] = [];
  const offset = path.config.barrierOffset + 1;
  let side = 1;
  for (let d = 24; d < path.length - 20; d += 34) {
    side = -side;
    // The pit buildings have their own light
    if (d < 60 && side > 0) continue;
    const p = path.pointAt(d, side * offset);
    const pool = path.pointAt(d, side * (offset - 6));
    // Local +X points to the driver's left, so lamps on the right reach towards it.
    const turn = Math.atan2(p.tx, p.tz) + (side > 0 ? 0 : Math.PI);
    spots.push({
      matrix: new Matrix4().makeRotationY(turn).setPosition(p.x, p.y, p.z),
      pool: new Matrix4().makeTranslation(pool.x, pool.y + 0.02, pool.z),
    });
  }
  const pole = merge([
    paint(new CylinderGeometry(0.1, 0.16, 8, 6).translate(0, 4, 0), 0x3a3e58),
    box(5, 0.14, 0.14, 2.4, 8, 0, 0x3a3e58),
  ]);
  const head = box(1.5, 0.14, 0.45, 4.6, 7.88, 0, 0xffe2a8);
  const disc = new CircleGeometry(8.5, 24).rotateX(-Math.PI / 2);
  const colors = new Float32Array(disc.getAttribute('position').count * 3);
  new Color(0xffc978).multiplyScalar(0.3).toArray(colors, 0); // bright centre, black edge
  disc.setAttribute('color', new BufferAttribute(colors, 3));
  const poolMaterial = new MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -12,
  });
  const group = new Group();
  for (const [geometry, material, key] of [[pole, flat(), 'matrix'], [head, glowing(), 'matrix'], [disc, poolMaterial, 'pool']] as const) {
    const mesh = new InstancedMesh(geometry, material, spots.length);
    spots.forEach((s, i) => mesh.setMatrixAt(i, s[key]));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

function createBillboards(path: TrackPath, keepOut: KeepOut[]): Group {
  const group = new Group();
  const signs = ['NITRO', 'DRIFT CLUB', 'RAMEN 24H', 'TURBO', 'HARBOR FM', 'NO BRAKES'];
  // On the outside of corners, where drivers look before turning in
  const corners: number[] = [];
  path.samples.forEach((s, i) => {
    const d = i * path.spacing;
    if (Math.abs(s.curvature) > 1 / 70 && d > 120 && d - (corners.at(-1) ?? 0) > 150) corners.push(d);
  });
  corners.slice(0, 9).forEach((d, i) => {
    const s = path.at(Math.round(d / path.spacing));
    const color = NEON[i % NEON.length];
    // Straight ahead from the start of the corner
    const x = s.x + s.tx * 62;
    const z = s.z + s.tz * 62;
    if (Math.abs(path.project(x, z).lateral) < 22) return;
    keepOut.push({ x, z, radius: 15 });
    const board = new Group();
    const face = new Mesh(new PlaneGeometry(20, 7), new MeshBasicMaterial({ map: signTexture(signs[i % signs.length], color), toneMapped: false }));
    face.position.set(0, 13, 0.3);
    board.add(
      face,
      new Mesh(merge([box(20.8, 7.8, 0.5, 0, 13, 0, 0x23263d), box(0.6, 11, 0.6, -6, 4.5, 0, 0x23263d), box(0.6, 11, 0.6, 6, 4.5, 0, 0x23263d)]), flat()),
    );
    board.position.set(x, s.y, z);
    board.rotation.y = Math.atan2(-s.tx, -s.tz);
    group.add(board);
  });
  return group;
}

function signTexture(text: string, color: number): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 224;
  const ctx = canvas.getContext('2d')!;
  const css = `#${color.toString(16).padStart(6, '0')}`;
  ctx.fillStyle = '#0c0f22';
  ctx.fillRect(0, 0, 640, 224);
  ctx.strokeStyle = css;
  ctx.lineWidth = 8;
  ctx.strokeRect(16, 16, 608, 192);
  ctx.font = "bold 128px Bahnschrift, 'Arial Narrow', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = css;
  ctx.shadowBlur = 36;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, 320, 120, 570);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createWheel(): { group: Group; turn(dt: number): void } {
  const radius = 25;
  const cabins = 14;
  const wheel = new Group();
  const neon: BufferGeometry[] = [
    paint(new TorusGeometry(radius, 0.28, 5, 56), 0xff2f9e),
    paint(new TorusGeometry(radius * 0.62, 0.2, 5, 40), 0x22d8ff),
  ];
  const pods: Mesh[] = [];
  const podMaterial = glowing();
  for (let i = 0; i < cabins; i++) {
    const angle = (i / cabins) * Math.PI * 2;
    neon.push(paint(new BoxGeometry(radius, 0.14, 0.14).translate(radius / 2, 0, 0).rotateZ(angle), i % 2 ? 0x9a5bff : 0x22d8ff));
    const pod = new Mesh(merge([box(2.2, 1.7, 1.8, 0, -1.6, 0, NEON[i % 4]), box(2.4, 0.3, 2, 0, -0.6, 0, 0xffffff)]), podMaterial);
    pod.position.set(Math.cos(angle) * radius, Math.sin(angle) * radius, 0);
    wheel.add(pod);
    pods.push(pod);
  }
  const lights = glowing();
  lights.side = DoubleSide;
  wheel.add(new Mesh(merge(neon), lights));
  wheel.position.y = radius + 5;

  const leg = (side: number, z: number) =>
    paint(new BoxGeometry(0.9, radius + 7, 0.9).translate(0, -(radius + 7) / 2, 0).rotateZ(side * 0.35).translate(0, radius + 5, z), 0x3a3e58);
  const group = new Group();
  group.add(wheel, new Mesh(merge([leg(1, 2.5), leg(-1, 2.5), leg(1, -2.5), leg(-1, -2.5), box(28, 1.4, 12, 0, 0, 0, 0x33364f)]), flat()));
  return {
    group,
    turn(dt) {
      wheel.rotation.z += dt * 0.13;
      for (const pod of pods) pod.rotation.z = -wheel.rotation.z;
    },
  };
}
