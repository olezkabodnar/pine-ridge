import {
  BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group,
  IcosahedronGeometry, InstancedMesh, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, PlaneGeometry, ShapeUtils, SphereGeometry,
  SRGBColorSpace, TorusGeometry, Vector2, type Material, type Object3D,
} from 'three';
import type { GraphicsPreset } from '../config/graphics';
import { merge, MeshBuilder, paint } from '../core/geometry';
import { createRandom } from '../core/math';
import { box, clouds, flat } from '../tracks/sceneryKit';
import type { Theme } from '../tracks/themes';
import { TREE_CELL, type Block, type House, type Land, type Landmark, type Road, type VillageMap } from './VillageMap';

/** A clear summer afternoon. */
export const VILLAGE_THEME: Pick<Theme, 'sky' | 'fog' | 'sun' | 'ambient' | 'night'> = {
  sky: { top: 0x3b86cc, middle: 0x93c8e8, horizon: 0xdfe9e2, sun: 0xffe9b8, stars: 0, aurora: 0 },
  fog: { near: 200, far: 980 },
  sun: { color: 0xfff0d0, intensity: 3.3, direction: [-0.5, 0.66, -0.42] },
  ambient: { sky: 0xcfe4f5, ground: 0x7b7a4e, intensity: 1.7 },
  night: false,
};

const LAND_COLORS: Record<Land, number> = {
  f: 0x66743d, r: 0x86a04c, g: 0xb9b05a, o: 0x8fa650, c: 0x7c9148, i: 0x99a06a, m: 0x6f8f4d, '.': 0x93a552,
};
const GROUND_CELL = 20;
/** The ground goes on this far past the edge. */
const GROUND_MARGIN = 1000;
const CHUNK = 220;
/** Trees closer than this have all their branches. */
const NEAR_TREES = 210;
const FAR_TREES = 820;

const WALLS = [0xe9e2d0, 0xf2efe6, 0xd9c49a, 0xd8d2c4, 0xc9a27e, 0xb5654a, 0xa9c0b4, 0xe3cf8f, 0x9fb4c4];
const ROOFS = [0x8b8d90, 0x7a4a3c, 0x9c4434, 0x5d6a58, 0x6d5648, 0x4c5a68, 0xa35a3e];
const FENCES = [0x5f7f58, 0x8a6a48, 0x4d7a8c, 0x9a9c98, 0x7b3f35, 0x6a7a4a, 0xb0a890];

/** Boxes, roofs and signs in the space of one object that stands somewhere, turned. Local +Z is its front. */
class Turned {
  private readonly sin: number;
  private readonly cos: number;

  constructor(private readonly mesh: MeshBuilder, private readonly x: number, private readonly z: number, angle: number) {
    this.sin = Math.sin(angle);
    this.cos = Math.cos(angle);
  }

  at(x: number, y: number, z: number): number[] {
    return [this.x + x * this.cos + z * this.sin, y, this.z - x * this.sin + z * this.cos];
  }

  /** `y` is the bottom. All faces point outwards, or shadows would get stripes. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: Color): void {
    const [a, b, c, e] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + (u * w) / 2, z + (v * d) / 2]);
    const corners = [a, b, c, e];
    corners.forEach((p, i) => {
      const q = corners[(i + 1) % 4];
      this.mesh.quad(this.at(q[0], y, q[1]), this.at(p[0], y, p[1]), this.at(p[0], y + h, p[1]), this.at(q[0], y + h, q[1]), color);
    });
    this.mesh.quad(this.at(e[0], y + h, e[1]), this.at(c[0], y + h, c[1]), this.at(b[0], y + h, b[1]), this.at(a[0], y + h, a[1]), color);
  }

  /** A pitched roof with its ridge along local X, and the walls below its ends. */
  roof(w: number, d: number, y: number, rise: number, over: number, color: Color, wall: Color): void {
    const [hw, hd] = [w / 2 + over, d / 2 + over];
    const low = y - (rise * over) / (d / 2);
    for (const s of [-1, 1]) {
      this.mesh.quad(this.at(-s * hw, low, s * hd), this.at(s * hw, low, s * hd), this.at(s * hw, y + rise, 0), this.at(-s * hw, y + rise, 0), color);
      this.mesh.triangle(this.at((s * w) / 2, y, (s * d) / 2), this.at((s * w) / 2, y, (-s * d) / 2), this.at((s * w) / 2, y + rise - 0.05, 0), wall);
    }
  }

  /** A flat pane just in front of a wall. `side` is 0 front, 1 back, 2 left, 3 right. */
  pane(side: number, out: number, along: number, y: number, w: number, h: number, color: Color): void {
    const p = (u: number, v: number) =>
      side === 0 ? this.at(u, v, out) : side === 1 ? this.at(u, v, -out) : side === 2 ? this.at(out, v, u) : this.at(-out, v, u);
    this.mesh.quad(p(along - w / 2, y), p(along + w / 2, y), p(along + w / 2, y + h), p(along - w / 2, y + h), color);
  }
}

const solid = () => new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92, side: DoubleSide, shadowSide: BackSide });

/** Everything that is drawn for the village. Trees are only there around the camera, because the forest is far too big. */
export class VillageView {
  readonly group = new Group();
  private readonly casters: Object3D[] = [];
  private readonly forest: Forest;

  constructor(map: VillageMap) {
    this.forest = new Forest(map);
    this.group.add(
      createGround(map), createRoads(map.roads), createWater(map), createWires(map), createPoles(map),
      ...createBuildings(map), createLandmarks(map.landmarks), clouds(0, 0, 0xffffff), ...this.forest.meshes,
    );
    this.group.traverse((object) => object.castShadow && this.casters.push(object));
  }

  setGraphics({ scenery, sceneryShadows }: GraphicsPreset): void {
    for (const object of this.casters) object.castShadow = sceneryShadows;
    this.forest.setAmount(scenery);
  }

  update(eye: { x: number; z: number }): void {
    this.forest.update(eye.x, eye.z);
  }
}

/**
 * Surfaces on the ground lie almost on top of each other. They are drawn in a fixed order and only
 * the ground itself fills the depth buffer, so they never flicker, however far away they are.
 */
function onGround(geometry: BufferGeometry, layer: number, options: { roughness?: number; metalness?: number } = {}): Mesh {
  const material = new MeshStandardMaterial({
    vertexColors: true, roughness: options.roughness ?? 0.96, metalness: options.metalness ?? 0, side: DoubleSide,
    depthWrite: layer === 0, polygonOffset: layer > 0, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer * 4,
  });
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = layer - 20;
  mesh.frustumCulled = false;
  return mesh;
}

/** All normals point up, whichever way round the triangles are. */
function level(mesh: MeshBuilder): BufferGeometry {
  const geometry = mesh.build();
  const normal = geometry.getAttribute('normal');
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  // DoubleSide turns normals over on back faces, so make every triangle face up
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i += 3) {
    const [ax, az, bx, bz, cx, cz] = [position.getX(i), position.getZ(i), position.getX(i + 1), position.getZ(i + 1), position.getX(i + 2), position.getZ(i + 2)];
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) >= 0) continue;
    position.setX(i + 1, cx);
    position.setZ(i + 1, cz);
    position.setX(i + 2, bx);
    position.setZ(i + 2, bz);
  }
  return geometry;
}

function createGround(map: VillageMap): Mesh {
  const random = createRandom(4);
  const colors = Object.fromEntries(Object.entries(LAND_COLORS).map(([k, c]) => [k, new Color(c)])) as Record<Land, Color>;
  const cols = (map.half.x * 2) / GROUND_CELL;
  const rows = (map.half.z * 2) / GROUND_CELL;
  // Shared corners would blur the noise, so each square has its own colour
  const mesh = new MeshBuilder();
  const square = (x: number, z: number, w: number, d: number, noise: number) => {
    const color = colors[map.landAt(x + w / 2, z + d / 2)].clone().multiplyScalar(noise);
    mesh.quad([x, 0, z], [x + w, 0, z], [x + w, 0, z + d], [x, 0, z + d], color);
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) square(-map.half.x + c * GROUND_CELL, -map.half.z + r * GROUND_CELL, GROUND_CELL, GROUND_CELL, 0.95 + random() * 0.1);
  }
  const { x, z } = map.half;
  const wide = 100;
  for (let u = -x - GROUND_MARGIN; u < x + GROUND_MARGIN; u += wide) {
    for (let v = -z - GROUND_MARGIN; v < z + GROUND_MARGIN; v += wide) {
      if (u + wide > -x && u < x && v + wide > -z && v < z) continue;
      square(u, v, wide, wide, 0.95 + random() * 0.1);
    }
  }
  return onGround(level(mesh), 0);
}

function createRoads(roads: readonly Road[]): Group {
  const group = new Group();
  const ribbon = (list: readonly Road[], extra: number, color: number, layer: number) => {
    const mesh = new MeshBuilder();
    const c = new Color(color);
    for (const { points: p, half } of list) {
      const w = half + extra;
      for (let i = 0; i < p.length; i += 2) {
        // A disc at every bend and end closes the gaps between the pieces, also at junctions
        const sides = 10;
        for (let k = 0; k < sides; k++) {
          const [a, b] = [(k / sides) * Math.PI * 2, ((k + 1) / sides) * Math.PI * 2];
          mesh.triangle([p[i], 0, p[i + 1]], [p[i] + Math.cos(a) * w, 0, p[i + 1] + Math.sin(a) * w], [p[i] + Math.cos(b) * w, 0, p[i + 1] + Math.sin(b) * w], c);
        }
        if (i === 0) continue;
        const [ax, az, bx, bz] = [p[i - 2], p[i - 1], p[i], p[i + 1]];
        const length = Math.hypot(bx - ax, bz - az) || 1;
        const [nx, nz] = [(-(bz - az) / length) * w, ((bx - ax) / length) * w];
        mesh.quad([ax - nx, 0, az - nz], [ax + nx, 0, az + nz], [bx + nx, 0, bz + nz], [bx - nx, 0, bz - nz], c);
      }
    }
    group.add(onGround(level(mesh), layer));
  };
  const paved = roads.filter((r) => r.paved);
  const dirt = roads.filter((r) => !r.paved);
  ribbon(roads.filter((r) => r.kind !== 'track'), 0.9, 0x9c9464, 1);
  ribbon(dirt, 0, 0xa8926a, 2);
  // Grass between the wheel tracks
  ribbon(dirt.filter((r) => r.kind === 'track').map((r) => ({ ...r, half: 0.35 })), 0, 0x8c914f, 3);
  ribbon(paved, 0, 0x6a6b6d, 4);
  ribbon(paved.filter((r) => r.kind === 'main'), 0, 0x595b5f, 5);

  // Dashes in the middle of the main roads
  const dashes = new MeshBuilder();
  const white = new Color(0xe4e2d8);
  for (const { points: p, kind } of roads) {
    if (kind !== 'main') continue;
    let phase = 0;
    for (let i = 2; i < p.length; i += 2) {
      const [ax, az] = [p[i - 2], p[i - 1]];
      const length = Math.hypot(p[i] - ax, p[i + 1] - az) || 1;
      const [tx, tz] = [(p[i] - ax) / length, (p[i + 1] - az) / length];
      let d = -phase;
      for (; d < length; d += 9) {
        const [from, to] = [Math.max(0, d), Math.min(length, d + 3)];
        if (to <= from) continue;
        const at = (along: number, side: number) => [ax + tx * along - tz * side, 0, az + tz * along + tx * side];
        dashes.quad(at(from, -0.08), at(from, 0.08), at(to, 0.08), at(to, -0.08), white);
      }
      phase = (length - (d - 9)) % 9;
    }
  }
  group.add(onGround(level(dashes), 6));
  return group;
}

function createWater(map: VillageMap): Group {
  const group = new Group();
  const layer = (grow: number, color: number, order: number, shine: { roughness?: number; metalness?: number }) => {
    const mesh = new MeshBuilder();
    const c = new Color(color);
    for (const outline of map.water) {
      const contour = outline.flatMap((_, i) => (i % 2 ? [] : [new Vector2(outline[i], outline[i + 1])]));
      const middle = contour.reduce((sum, p) => sum.add(p), new Vector2()).divideScalar(contour.length);
      const points = contour.map((p) => p.clone().add(p.clone().sub(middle).setLength(grow)));
      for (const [a, b, d] of ShapeUtils.triangulateShape(points, [])) {
        mesh.triangle([points[a].x, 0, points[a].y], [points[b].x, 0, points[b].y], [points[d].x, 0, points[d].y], c);
      }
    }
    group.add(onGround(level(mesh), order, shine));
  };
  layer(2.5, 0xa79b6c, 1, {});
  layer(0, 0x3f7fa0, 7, { roughness: 0.18, metalness: 0.1 });
  return group;
}

function createBuildings(map: VillageMap): Mesh[] {
  const chunks = new Map<string, MeshBuilder>();
  const chunk = (x: number, z: number) => {
    const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let mesh = chunks.get(key);
    if (!mesh) chunks.set(key, (mesh = new MeshBuilder()));
    return mesh;
  };
  for (const house of map.houses) addHouse(chunk(house.x, house.z), house);
  for (const block of map.blocks) addBlock(chunk(block.outline[0], block.outline[1]), block);
  for (const { ax, az, bx, bz, seed } of map.fences) {
    const length = Math.hypot(bx - ax, bz - az);
    const at = new Turned(chunk(ax, az), (ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az));
    const random = createRandom(seed + 77);
    const color = new Color(FENCES[Math.floor(random() * FENCES.length)]);
    const height = 1.15 + random() * 0.55;
    const dark = color.clone().multiplyScalar(0.78);
    // Panels in two shades, with posts
    const panels = Math.max(1, Math.round(length / 2.4));
    for (let i = 0; i < panels; i++) {
      const z = (-0.5 + (i + 0.5) / panels) * length;
      at.box(0.07, height - 0.08, length / panels, 0, 0.08, z, i % 2 ? color : color.clone().multiplyScalar(0.94));
      at.box(0.14, height + 0.1, 0.14, 0, 0, (-0.5 + i / panels) * length, dark);
    }
  }
  return [...chunks.values()].map((builder) => {
    const mesh = new Mesh(builder.build(), solid());
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  });
}

function addHouse(mesh: MeshBuilder, { x, z, angle, width: w, depth: d, height: h, seed }: House): void {
  const random = createRandom(seed * 31 + 5);
  const at = new Turned(mesh, x, z, angle);
  const pick = (list: number[]) => new Color(list[Math.floor(random() * list.length)]).multiplyScalar(0.94 + random() * 0.1);
  const [wall, roof] = [pick(WALLS), pick(ROOFS)];
  const trim = new Color(random() < 0.7 ? 0xf4f1e8 : 0x5c7fa0);
  const glass = new Color(0x3b4e5c);
  at.box(w + 0.16, 0.45, d + 0.16, 0, 0, 0, new Color(0x8f8a80));
  at.box(w, h, d, 0, 0, 0, wall);
  const rise = d * (0.3 + random() * 0.12);
  at.roof(w, d, h, rise, 0.45, roof, wall.clone().multiplyScalar(0.92));
  at.box(0.55, 1.5, 0.55, w * (random() < 0.5 ? 0.24 : -0.24), h + rise * 0.55, -d * 0.1, new Color(0x8c5240));

  const window = (side: number, out: number, along: number) => {
    at.pane(side, out + 0.03, along, 1, 1.35, 1.4, trim);
    at.pane(side, out + 0.05, along - 0.3, 1.12, 0.5, 1.16, glass);
    at.pane(side, out + 0.05, along + 0.3, 1.12, 0.5, 1.16, glass);
  };
  const count = Math.max(2, Math.round(w / 3.2));
  const door = Math.floor(random() * count);
  for (const side of [0, 1]) {
    for (let i = 0; i < count; i++) {
      const along = ((i + 0.5) / count - 0.5) * w;
      if (side === 0 && i === door && w > 6) {
        at.pane(0, d / 2 + 0.04, along, 0.3, 1.1, 2.1, new Color(0x6b4632));
        at.box(1.7, 0.3, 1, along, 0, d / 2 + 0.5, new Color(0xa39d92));
      } else window(side, d / 2, along);
    }
  }
  for (const side of [2, 3]) window(side, w / 2, random() < 0.5 ? -d * 0.2 : d * 0.2);
  // A small window under the roof
  if (rise > 2.2) for (const side of [2, 3]) at.pane(side, w / 2 + 0.03, 0, h + 0.4, 0.7, 0.8, glass);
}

/** A big building with a flat roof: the school, shops, workshops. */
function addBlock(mesh: MeshBuilder, { outline, height }: Block): void {
  const wall = new Color(height > 5 ? 0xd9d0bb : 0xc4bcab);
  const [glass, edge] = [new Color(0x46606f), new Color(0x7f7a70)];
  const contour = outline.flatMap((_, i) => (i % 2 ? [] : [new Vector2(outline[i], outline[i + 1])]));
  const turn = Math.sign(ShapeUtils.area(contour));
  contour.forEach((a, i) => {
    const b = contour[(i + 1) % contour.length];
    const length = a.distanceTo(b);
    if (length < 0.05) return;
    const [tx, tz] = [(b.x - a.x) / length, (b.y - a.y) / length];
    const [nx, nz] = [tz * turn, -tx * turn];
    const at = (along: number, y: number, out: number) => [a.x + tx * along + nx * out, y, a.y + tz * along + nz * out];
    const pane = (from: number, to: number, low: number, high: number, out: number, color: Color) =>
      turn > 0
        ? mesh.quad(at(to, low, out), at(from, low, out), at(from, high, out), at(to, high, out), color)
        : mesh.quad(at(from, low, out), at(to, low, out), at(to, high, out), at(from, high, out), color);
    pane(0, length, 0, height, 0, wall);
    pane(0, length, height - 0.35, height + 0.25, 0.08, edge);
    const count = Math.floor(length / 3);
    for (let floor = 0; floor * 3.2 + 3 < height; floor++) {
      for (let k = 0; k < count; k++) {
        const middle = ((k + 0.5) / count) * length;
        pane(middle - 0.8, middle + 0.8, floor * 3.2 + 0.95, floor * 3.2 + 2.45, 0.05, glass);
      }
    }
  });
  for (const [a, b, c] of ShapeUtils.triangulateShape(contour, [])) {
    mesh.triangle(...([a, b, c].map((i) => [contour[i].x, height, contour[i].y]) as [number[], number[], number[]]), edge);
  }
}

function createPoles(map: VillageMap): InstancedMesh {
  const geometry = merge([
    paint(new CylinderGeometry(0.1, 0.17, 8, 6).translate(0, 4, 0), 0xb3aea2),
    box(0.1, 0.1, 1.5, 0, 7.5, 0, 0x8b867b),
    // The lamp hangs over the road
    box(0.07, 0.07, 1.5, 0, 6.9, 0.75, 0x7d8083),
    box(0.24, 0.12, 0.5, 0, 6.85, 1.6, 0xd9d7cc),
  ]);
  const mesh = new InstancedMesh(geometry, flat(), map.poles.length);
  const post = new Group();
  map.poles.forEach((p, i) => {
    post.position.set(p.x, 0, p.z);
    post.rotation.y = p.angle;
    post.updateMatrix();
    mesh.setMatrixAt(i, post.matrix);
  });
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

function createWires(map: VillageMap): LineSegments {
  const points: number[] = [];
  const PIECES = 5;
  for (const { x, z, next } of map.poles) {
    if (!next || Math.hypot(next.x - x, next.z - z) > 70) continue;
    const length = Math.hypot(next.x - x, next.z - z);
    const [nx, nz] = [-(next.z - z) / length, (next.x - x) / length];
    for (const side of [-0.7, 0.7]) {
      const at = (t: number) => [x + (next.x - x) * t + nx * side, 7.55 - 4 * 0.7 * t * (1 - t), z + (next.z - z) * t + nz * side];
      for (let i = 0; i < PIECES; i++) points.push(...at(i / PIECES), ...at((i + 1) / PIECES));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
  const lines = new LineSegments(geometry, new LineBasicMaterial({ color: 0x3a3d42 }));
  lines.frustumCulled = false;
  return lines;
}

const SIGNS: Record<string, { text: string; color: string }> = {
  shop: { text: 'МАГАЗИН', color: '#b5382c' },
  post_office: { text: 'ПОШТА', color: '#c79a16' },
  doctors: { text: 'АМБУЛАТОРІЯ', color: '#2d7d58' },
  townhall: { text: 'СТАРОСТАТ', color: '#2b5da0' },
  school: { text: 'ШКОЛА', color: '#2b5da0' },
  kindergarten: { text: 'ДИТЯЧИЙ САДОК', color: '#c26a1d' },
};

/** A painted board that can be read from local +Z, and from behind too. */
function board(text: string, w: number, h: number, back: string, ink: string): Group {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round((512 * h) / w);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
  ctx.fillStyle = ink;
  ctx.font = `bold ${Math.round(canvas.height * 0.56)}px Bahnschrift, 'Arial Narrow', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, canvas.height * 0.53, 450);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const group = new Group();
  const material = new MeshStandardMaterial({ map: texture, roughness: 0.8 });
  for (const s of [1, -1]) {
    const face = new Mesh(new PlaneGeometry(w, h), material);
    face.position.z = s * 0.05;
    face.rotation.y = s > 0 ? 0 : Math.PI;
    group.add(face);
  }
  const plate = new Mesh(new BoxGeometry(w + 0.04, h + 0.04, 0.08), new MeshStandardMaterial({ color: 0x85888c, roughness: 0.7 }));
  plate.castShadow = true;
  group.add(plate);
  return group;
}

function createLandmarks(landmarks: readonly Landmark[]): Group {
  const group = new Group();
  for (const { kind, name, x, z, angle } of landmarks) {
    const object = new Group();
    object.position.set(x, 0, z);
    object.rotation.y = angle;
    const add = (...parts: BufferGeometry[]) => {
      const mesh = new Mesh(merge(parts), solid());
      mesh.castShadow = mesh.receiveShadow = true;
      object.add(mesh);
    };
    const sign = (text: string, w: number, h: number, y: number, at: number, back: string, ink: string) => {
      const face = board(text, w, h, back, ink);
      face.position.set(0, y, at);
      object.add(face);
    };
    if (kind === 'entrance') {
      add(box(0.12, 2.6, 0.12, -1.2, 1.3, -0.12, 0x85888c), box(0.12, 2.6, 0.12, 1.2, 1.3, -0.12, 0x85888c));
      sign('БАБИНЦІ', 3.4, 0.95, 2.2, 0, '#f4f4f0', '#17181a');
    } else if (kind === 'bus_stop') {
      add(
        box(4.4, 2.5, 0.14, 0, 1.25, -0.9, 0x4f8a9c), box(0.14, 2.5, 1.5, -2.15, 1.25, -0.2, 0x5d9aac), box(0.14, 2.5, 1.5, 2.15, 1.25, -0.2, 0x5d9aac),
        box(4.9, 0.14, 2.3, 0, 2.55, -0.1, 0xd9a92e), box(3.4, 0.1, 0.45, 0, 0.5, -0.6, 0x8a6a48), box(4.8, 0.12, 2.4, 0, 0.05, -0.1, 0xa8a49a),
      );
      if (name) sign(name, 2.6, 0.45, 2.85, 0.85, '#f4f4f0', '#1d4f86');
    } else if (kind === 'place_of_worship') add(...church());
    else if (kind === 'water_tower') {
      add(
        paint(new CylinderGeometry(0.85, 0.95, 13, 10).translate(0, 6.5, 0), 0xa9aeb0), paint(new CylinderGeometry(1.75, 0.95, 1.6, 12).translate(0, 13.8, 0), 0x979c9f),
        paint(new CylinderGeometry(1.75, 1.75, 5, 12).translate(0, 17.1, 0), 0xb4b9bb), paint(new ConeGeometry(1.95, 1.2, 12).translate(0, 20.2, 0), 0x8a5040),
      );
    } else if (kind === 'mast') add(...mast());
    else {
      const look = SIGNS[kind];
      if (!look) continue;
      add(box(0.12, 2.6, 0.12, 0, 1.3, -0.12, 0x85888c));
      sign(look.text, look.text.length > 8 ? 3.2 : 2.3, 0.62, 2.7, 0, look.color, '#ffffff');
    }
    group.add(object);
  }
  return group;
}

function church(): BufferGeometry[] {
  const [white, gold, roof] = [0xf3efe4, 0xe0b040, 0x3f7d62];
  const dome = (r: number, x: number, y: number, z: number) => [
    paint(new CylinderGeometry(r * 0.8, r * 0.8, r * 1.5, 10).translate(x, y + r * 0.7, z), white),
    paint(new SphereGeometry(r, 12, 8).scale(1, 1.1, 1).translate(x, y + r * 2.1, z), gold),
    paint(new ConeGeometry(r * 0.35, r * 1.1, 8).translate(x, y + r * 3.5, z), gold),
    box(0.12, 1.5, 0.12, x, y + r * 4.2 + 0.5, z, gold), box(0.7, 0.12, 0.12, x, y + r * 4.2 + 0.75, z, gold),
  ];
  return [
    box(9, 6, 11, 0, 3, -2.5, white), box(5.5, 9.5, 5.5, 0, 4.75, 5.5, white),
    box(9.5, 0.4, 11.5, 0, 6.1, -2.5, roof), box(6, 0.4, 6, 0, 9.6, 5.5, roof), box(6.4, 1.6, 7, 0, 7, -2.5, white), box(6.9, 0.35, 7.5, 0, 7.9, -2.5, roof),
    ...dome(2.1, 0, 8, -2.5), ...dome(1.4, 0, 9.7, 5.5),
    box(1.8, 3, 0.2, 0, 1.5, 8.3, 0x6b4632),
    ...[-6, -2.5, 1].flatMap((z) => [-1, 1].map((s) => box(0.1, 2.4, 1.1, s * 4.52, 3, z, 0x3b4e5c))),
  ];
}

function mast(): BufferGeometry[] {
  const parts: BufferGeometry[] = [];
  const sections = 9;
  for (let i = 0; i < sections; i++) {
    const [y, r, color] = [i * 5, 1.5 - i * 0.14, i % 2 ? 0xe9e6dc : 0xc23a2c];
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) parts.push(box(0.14, 5, 0.14, sx * r, y + 2.5, sz * r, color));
    for (const s of [-1, 1]) parts.push(box(r * 2, 0.1, 0.1, 0, y + 5, s * r, color), box(0.1, 0.1, r * 2, s * r, y + 5, 0, color));
    parts.push(paint(new BoxGeometry(0.08, Math.hypot(5, r * 2), 0.08).rotateZ(Math.atan2(r * 2, 5) * (i % 2 ? 1 : -1)).translate(0, y + 2.5, r), color));
  }
  parts.push(paint(new TorusGeometry(0.7, 0.12, 5, 10).translate(0, 41, 0.9), 0xd8d8d4));
  return parts;
}

/** A pine of the forests near Kyiv: a long bare trunk, orange at the top, with the branches high up. */
function pineTree(): BufferGeometry {
  const crown = (r: number, x: number, y: number, z: number, color: number) => paint(new IcosahedronGeometry(r, 0).scale(1, 0.62, 1).translate(x, y, z), color);
  return merge([
    paint(new CylinderGeometry(0.2, 0.3, 5, 6).translate(0, 2.5, 0), 0x6e5644), paint(new CylinderGeometry(0.12, 0.2, 5.5, 6).translate(0, 7.7, 0), 0xb0713f),
    crown(2.3, 0.2, 8.2, 0, 0x54804a), crown(1.9, -0.7, 9.6, 0.5, 0x608c50), crown(1.7, 0.7, 10.5, -0.4, 0x5a864a), crown(1.1, 0, 11.7, 0, 0x6a985a),
  ]);
}

function leafTree(): BufferGeometry {
  const leaf = (r: number, x: number, y: number, z: number, color: number) => paint(new IcosahedronGeometry(r, 0).scale(1, 0.95, 1).translate(x, y, z), color);
  return merge([
    paint(new CylinderGeometry(0.16, 0.26, 3.4, 6).translate(0, 1.6, 0), 0xcfc9ba),
    leaf(1.9, 0, 4.5, 0, 0x6d9440), leaf(1.4, 1, 3.8, 0.5, 0x618738), leaf(1.4, -0.9, 3.9, -0.6, 0x7aa14a), leaf(1.2, 0.1, 6, 0.1, 0x7ca44c),
  ]);
}

const farPine = () => merge([
  paint(new CylinderGeometry(0.2, 0.25, 7, 3, 1, true).translate(0, 3.5, 0), 0x8a6143),
  paint(new ConeGeometry(2.3, 5.6, 5, 1, true).translate(0, 9.6, 0), 0x456839), paint(new ConeGeometry(2.2, 1.6, 5, 1, true).rotateX(Math.PI).translate(0, 6.1, 0), 0x3b5a35),
]);
const farLeaf = () => merge([
  paint(new CylinderGeometry(0.2, 0.25, 3, 3, 1, true).translate(0, 1.5, 0), 0xcfc9ba),
  paint(new ConeGeometry(2, 3, 5, 1, true).translate(0, 5.3, 0), 0x719843), paint(new ConeGeometry(2, 1.8, 5, 1, true).rotateX(Math.PI).translate(0, 2.95, 0), 0x618738),
]);

/** The trees around the camera, with simple ones further away. */
class Forest {
  readonly meshes: InstancedMesh[];
  private amount = 1;
  private at: { x: number; z: number } | null = null;

  constructor(private readonly map: VillageMap) {
    const make = (geometry: BufferGeometry, count: number, shadows: boolean) => {
      const mesh = new InstancedMesh(geometry, solid() as Material, count);
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      mesh.instanceColor = null;
      mesh.setColorAt(0, new Color(1, 1, 1));
      mesh.instanceColor!.setUsage(DynamicDrawUsage);
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
      mesh.frustumCulled = false;
      mesh.count = 0;
      return mesh;
    };
    this.meshes = [make(pineTree(), 2200, true), make(leafTree(), 1200, true), make(farPine(), 22000, false), make(farLeaf(), 9000, false)];
  }

  /** Share of the trees that is drawn, in the graphics settings. */
  setAmount(amount: number): void {
    this.amount = amount;
    this.at = null;
  }

  update(x: number, z: number): void {
    if (this.at && Math.hypot(x - this.at.x, z - this.at.z) < 25) return;
    this.at = { x, z };
    const counts = [0, 0, 0, 0];
    // Trees near the road stay, because cars crash into them. Fewer of the distant ones are drawn.
    const reach = FAR_TREES * (0.4 + 0.6 * this.amount);
    const cells = Math.ceil(reach / TREE_CELL);
    const [ox, oz] = [Math.floor(x / TREE_CELL), Math.floor(z / TREE_CELL)];
    for (let cx = ox - cells; cx <= ox + cells; cx++) {
      for (let cz = oz - cells; cz <= oz + cells; cz++) {
        const away = Math.hypot((cx + 0.5) * TREE_CELL - x, (cz + 0.5) * TREE_CELL - z);
        if (away > reach) continue;
        const far = away > NEAR_TREES;
        for (const tree of this.map.treesIn(cx, cz)) {
          if (far && this.amount < 1 && (tree.turn * 7.3) % 1 > this.amount) continue;
          const kind = (far ? 2 : 0) + (tree.pine ? 0 : 1);
          const mesh = this.meshes[kind];
          const i = counts[kind];
          if (i >= mesh.instanceMatrix.count) continue;
          counts[kind]++;
          const { scale: s, turn, shade } = tree;
          const [sin, cos] = [Math.sin(turn) * s, Math.cos(turn) * s];
          mesh.instanceMatrix.array.set([cos, 0, -sin, 0, 0, s, 0, 0, sin, 0, cos, 0, tree.x, -0.05, tree.z, 1], i * 16);
          mesh.instanceColor!.array.fill(shade, i * 3, i * 3 + 3);
        }
      }
    }
    this.meshes.forEach((mesh, i) => {
      mesh.count = counts[i];
      mesh.instanceMatrix.needsUpdate = true;
      mesh.instanceColor!.needsUpdate = true;
    });
  }
}
