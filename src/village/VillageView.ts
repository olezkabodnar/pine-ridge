import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DynamicDrawUsage, Group, IcosahedronGeometry, InstancedMesh,
  LineBasicMaterial, LineSegments, Mesh, ShapeUtils, SphereGeometry, TorusGeometry, Vector2, type Material, type Object3D, type Texture,
} from 'three';
import type { GraphicsPreset } from '../config/graphics';
import { merge, MeshBuilder, paint } from '../core/geometry';
import { createRandom } from '../core/math';
import { box, clouds, flat } from '../tracks/sceneryKit';
import type { Theme } from '../tracks/themes';
import { growing, leafMaterial, leaves, wood } from './foliage';
import { addBlock, board, BuildingParts, level, onGround, solid, Turned } from './shapes';
import { asphalt, grass, onWorld } from './surfaces';
import { CROSSING, onStreet } from './centre';
import { createCentre } from './CentreView';
import { TREE_CELL, type House, type Land, type Landmark, type Road, type VillageMap } from './VillageMap';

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
/** Walls of these colours are brick. */
const BRICK = new Set([0xf2efe6, 0xc9a27e, 0xb5654a]);
const FENCES = [0x5f7f58, 0x8a6a48, 0x4d7a8c, 0x9a9c98, 0x7b3f35, 0x6a7a4a, 0xb0a890];

/** Everything that is drawn for the village. Trees are only there around the camera, because the forest is far too big. */
export class VillageView {
  readonly group = new Group();
  private readonly casters: Object3D[] = [];
  private readonly forest: Forest;

  constructor(map: VillageMap) {
    this.forest = new Forest(map);
    this.group.add(
      createGround(map), createRoads(map.roads), createWater(map), createWires(map), createPoles(map),
      ...createBuildings(map), createLandmarks(map.landmarks), createCentre(map), clouds(0, 0, 0xffffff), ...this.forest.meshes,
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
  return onGround(onWorld(level(mesh), 7), 0, { map: grass() });
}

function createRoads(roads: readonly Road[]): Group {
  const group = new Group();
  const ribbon = (list: readonly Road[], extra: number, color: number, layer: number, map?: Texture) => {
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
    const geometry = level(mesh);
    group.add(onGround(map ? onWorld(geometry, 9) : geometry, layer, { map }));
  };
  const worn = asphalt();
  const paved = roads.filter((r) => r.paved);
  const dirt = roads.filter((r) => !r.paved);
  ribbon(roads.filter((r) => r.kind !== 'track'), 0.9, 0x9c9464, 1);
  ribbon(dirt, 0, 0xa8926a, 2);
  // Grass between the wheel tracks
  ribbon(dirt.filter((r) => r.kind === 'track').map((r) => ({ ...r, half: 0.35 })), 0, 0x8c914f, 3);
  ribbon(paved, 0, 0x84847f, 4, worn);
  ribbon(paved.filter((r) => r.kind === 'main'), 0, 0x7d7b75, 5, worn);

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
        // The crossing at the school has no dashes
        const [cx, cz] = onStreet(CROSSING, 0);
        if (Math.hypot(ax + tx * from - cx, az + tz * from - cz) < 7) continue;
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
  const chunks = new Map<string, BuildingParts>();
  const parts = (x: number, z: number) => {
    const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
    let mesh = chunks.get(key);
    if (!mesh) chunks.set(key, (mesh = new BuildingParts()));
    return mesh;
  };
  const chunk = (x: number, z: number) => parts(x, z).plain;
  for (const house of map.houses) addHouse(parts(house.x, house.z), house);
  for (const block of map.blocks) if (!block.style) addBlock(chunk(block.outline[0], block.outline[1]), block);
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
  return [...chunks.values()].flatMap((c) => c.meshes());
}

function addHouse({ plain: mesh, masonry, roofs }: BuildingParts, { x, z, angle, width: w, depth: d, height: h, seed }: House): void {
  const random = createRandom(seed * 31 + 5);
  const at = new Turned(mesh, x, z, angle);
  const pick = (list: number[]): [number, Color] => {
    const hex = list[Math.floor(random() * list.length)];
    return [hex, new Color(hex).multiplyScalar(0.94 + random() * 0.1)];
  };
  const [[wallHex, wall], [, roof]] = [pick(WALLS), pick(ROOFS)];
  const walls = BRICK.has(wallHex) ? new Turned(masonry, x, z, angle) : at;
  const trim = new Color(random() < 0.7 ? 0xf4f1e8 : 0x5c7fa0);
  const glass = new Color(0x3b4e5c);
  at.box(w + 0.16, 0.45, d + 0.16, 0, 0, 0, new Color(0x8f8a80));
  walls.box(w, h, d, 0, 0, 0, wall);
  const rise = d * (0.3 + random() * 0.12);
  walls.roof(w, d, h, rise, 0.45, roof, wall.clone().multiplyScalar(0.92), roofs);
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

function createPoles(map: VillageMap): InstancedMesh {
  const geometry = merge([
    paint(new CylinderGeometry(0.1, 0.17, 8, 6).translate(0, 4, 0), 0xb3aea2),
    // Whitewashed at the foot, as everywhere in the village
    paint(new CylinderGeometry(0.17, 0.19, 1.3, 6).translate(0, 0.65, 0), 0xeceae2),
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
  return growing([
    wood(paint(new CylinderGeometry(0.1, 0.26, 5, 6).translate(0, 2.4, 0), 0xcfc9ba)),
    leaves([
      { x: 0, y: 4.5, z: 0, radius: 1.8, color: 0x6d9440 }, { x: 1, y: 3.8, z: 0.5, radius: 1.3, color: 0x618738 }, { x: -0.9, y: 3.9, z: -0.6, radius: 1.3, color: 0x7aa14a },
      { x: 0.1, y: 6, z: 0.1, radius: 1.25, color: 0x7ca44c },
    ], 20, 1.3, 3),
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
    const make = (geometry: BufferGeometry, count: number, shadows: boolean, material: Material = solid()) => {
      const mesh = new InstancedMesh(geometry, material, count);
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
    this.meshes = [make(pineTree(), 2200, true), make(leafTree(), 1200, true, leafMaterial()), make(farPine(), 22000, false), make(farLeaf(), 9000, false)];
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
