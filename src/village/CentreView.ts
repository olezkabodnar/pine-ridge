import {
  BufferAttribute, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Group, InstancedMesh, LineBasicMaterial, LineSegments, Mesh,
  Object3D, ShapeUtils, Vector2, type Texture,
} from 'three';
import { MeshBuilder, paint } from '../core/geometry';
import {
  CENTRE_FENCES, CENTRE_TREES, CROSSING, DAM, onStreet, PAVING, PITCH, STREET_ANGLE, STREET_LENGTH, type CentreFence, type Surface, type TreeKind,
} from './centre';
import { growing, leafMaterial, leaves, wood, type Clump } from './foliage';
import { addBlock, board, BuildingParts, level, onGround, solid, Turned } from './shapes';
import { bricks, concrete, grass, onWorld } from './surfaces';
import type { Block, VillageMap } from './VillageMap';

const paintOf = (hex: number) => new Color(hex);
const [GLASS, WHITE, DARK] = [paintOf(0x3b4e5c), paintOf(0xf1eee6), paintOf(0x3a3f3d)];

/** What is drawn from photos: the street from the school to the village hall, the shop, and the factory behind the pond. */
export function createCentre(map: VillageMap): Group {
  const group = new Group();
  group.add(...createPaving(), createMarkings(), createKerbs(), createDam(), ...createFences(), ...createTrees(), createSports());
  const parts = new BuildingParts();
  for (const block of map.blocks) {
    if (!block.style) continue;
    for (const extra of BUILDINGS[block.style](parts.plain, block, parts)) group.add(extra);
  }
  group.add(...parts.meshes());
  return group;
}

function createPaving(): Mesh[] {
  const [tile, plain] = [bricks(), concrete()];
  const looks: Record<Surface, { color: number; layer: number; map: Texture; metres: number }> = {
    lawn: { color: 0x7d9c48, layer: 1, map: grass(), metres: 7 },
    sand: { color: 0xcdbf98, layer: 2, map: plain, metres: 4 },
    turf: { color: 0x4c8a4a, layer: 2, map: plain, metres: 3 },
    soil: { color: 0x6f5a43, layer: 3, map: plain, metres: 3 },
    patch: { color: 0x57534e, layer: 5.5, map: plain, metres: 2 },
    concrete: { color: 0xa9a69c, layer: 2, map: plain, metres: 5 },
    tiles: { color: 0xd9c285, layer: 7, map: tile, metres: 1.6 },
    border: { color: 0x9b6a66, layer: 8, map: tile, metres: 1.6 },
  };
  return (Object.keys(looks) as Surface[]).map((surface) => {
    const { color, layer, map, metres } = looks[surface];
    const mesh = new MeshBuilder();
    for (const { outline } of PAVING.filter((p) => p.surface === surface)) {
      const contour = outline.flatMap((_, i) => (i % 2 ? [] : [new Vector2(outline[i], outline[i + 1])]));
      for (const face of ShapeUtils.triangulateShape(contour, [])) {
        const [a, b, c] = face.map((i) => [contour[i].x, 0, contour[i].y]);
        mesh.triangle(a, b, c, paintOf(color));
      }
    }
    return onGround(onWorld(level(mesh), metres, STREET_ANGLE), layer, { map });
  });
}

/** The unbroken line of the street, the crossing at the school and the lines of the pitch. */
function createMarkings(): Mesh {
  const mesh = new MeshBuilder();
  const white = paintOf(0xe4e2d8);
  const strip = (a0: number, a1: number, o0: number, o1: number) => {
    const at = (a: number, o: number) => {
      const [x, z] = onStreet(a, o);
      return [x, 0, z];
    };
    mesh.quad(at(a0, o0), at(a1, o0), at(a1, o1), at(a0, o1), white);
  };
  strip(9, CROSSING - 3, -0.07, 0.07);
  strip(CROSSING + 3, STREET_LENGTH - 2, -0.07, 0.07);
  for (let o = -3.5; o < 3.5; o += 1) strip(CROSSING - 2, CROSSING + 2, o, o + 0.5);
  const { along: a, out: o, length, width } = PITCH;
  const [l, w] = [length / 2 - 0.6, width / 2 - 0.6];
  for (const s of [-1, 1]) {
    strip(a - l, a + l, o + s * w - 0.05, o + s * w + 0.05);
    strip(a + s * l - 0.05, a + s * l + 0.05, o - w, o + w);
    strip(a + s * (l - 6) - 0.05, a + s * (l - 6) + 0.05, o - 5, o + 5);
    for (const t of [-5, 5]) strip(a + Math.min(s * l, s * (l - 6)), a + Math.max(s * l, s * (l - 6)), o + t - 0.05, o + t + 0.05);
  }
  strip(a - 0.05, a + 0.05, o - w, o + w);
  return onGround(level(mesh), 9);
}

function createKerbs(): Mesh {
  const mesh = new MeshBuilder();
  const [grey, light] = [paintOf(0xaaa8a0), paintOf(0xbab8b0)];
  const stone = (x: number, z: number, angle: number, length: number, height: number, color: Color) => new Turned(mesh, x, z, angle).box(0.16, height, length, 0, 0, 0, color);
  for (let a = 7.5, i = 0; a < STREET_LENGTH; a++, i++) {
    // Lower where people cross
    stone(...onStreet(a, 4.07), STREET_ANGLE, 0.98, Math.abs(a - CROSSING) < 2.5 ? 0.03 : 0.1, i % 2 ? grey : light);
  }
  // Whitewashed kerbs in front of the shop, with gaps to drive in
  for (let z = -287; z > -320; z -= 1.05) {
    if (z < -300 && z > -306) continue;
    const x = 453.4 + Math.max(0, -290.3 - z) * 0.166 + Math.max(0, -314.4 - z) * 0.1;
    stone(x + 0.5, z, -0.18, 0.95, 0.16, WHITE);
  }
  const built = new Mesh(mesh.build(), solid());
  built.receiveShadow = true;
  return built;
}

/** Sloping concrete plates along the water, with grass behind. */
function createDam(): Mesh {
  const mesh = new MeshBuilder();
  for (let i = 1; i < DAM.length; i++) {
    const [a, b] = [DAM[i - 1], DAM[i]];
    const count = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3);
    for (let k = 0; k < count; k++) {
      // Each end: the water's edge, the top, and the far foot
      const at = (t: number, j: number, y: number) => [a[j] + (b[j] - a[j]) * t, y, a[j + 1] + (b[j + 1] - a[j + 1]) * t];
      const [t, u, joint] = [k / count, (k + 1) / count, (k + 0.96) / count];
      mesh.quad(at(t, 0, 0), at(joint, 0, 0), at(joint, 2, 1.5), at(t, 2, 1.5), paintOf(k % 3 ? 0xb5b1a5 : 0xa5a298));
      mesh.quad(at(joint, 0, 0), at(u, 0, 0), at(u, 2, 1.5), at(joint, 2, 1.5), paintOf(0x6f6d66));
      mesh.quad(at(t, 2, 1.5), at(u, 2, 1.5), at(u, 4, 0), at(t, 4, 0), paintOf(0x86964f));
    }
  }
  const built = new Mesh(mesh.build(), solid());
  built.receiveShadow = true;
  return built;
}

function createFences(): Object3D[] {
  const mesh = new MeshBuilder();
  const net: number[] = [];
  for (const fence of CENTRE_FENCES) {
    const p = fence.points;
    for (let i = 2; i < p.length; i += 2) addFence(mesh, net, fence, p[i - 2], p[i - 1], p[i], p[i + 1]);
  }
  const built = new Mesh(mesh.build(), solid());
  built.castShadow = built.receiveShadow = true;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(net), 3));
  return [built, new LineSegments(geometry, new LineBasicMaterial({ color: 0x2b6b4b, transparent: true, opacity: 0.55 }))];
}

function addFence(mesh: MeshBuilder, net: number[], { style, color: hex, height, back, posts: brick }: CentreFence, ax: number, az: number, bx: number, bz: number): void {
  const length = Math.hypot(bx - ax, bz - az);
  const at = new Turned(mesh, (ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az));
  const color = paintOf(hex);
  const dark = color.clone().multiplyScalar(0.72);
  /** Pieces of about this size, from one end to the other: their middle, and their length. */
  const each = (size: number, put: (z: number, piece: number, i: number) => void) => {
    const count = Math.max(1, Math.round(length / size));
    for (let i = 0; i < count; i++) put((-0.5 + (i + 0.5) / count) * length, length / count, i);
  };
  const posts = (size: number, thick: number, tall: number, shade: Color) => {
    each(size, (z, piece) => at.box(thick, tall, thick, 0, 0, z - piece / 2, shade));
    at.box(thick, tall, thick, 0, 0, length / 2, shade);
  };
  if (style === 'sheet') {
    // Ribbed steel
    each(0.26, (z, piece, i) => at.box(i % 2 ? 0.03 : 0.08, height - 0.1, piece, 0, 0.1, z, i % 2 ? color.clone().multiplyScalar(0.86) : color));
    at.box(0.1, 0.05, length, 0, height, 0, dark);
    if (back) at.box(0.02, height - 0.1, length, 0.05, 0.1, 0, paintOf(back));
    if (brick) {
      posts(9, 0.42, height + 0.15, paintOf(brick));
      at.box(0.22, 0.28, length, 0, 0, 0, paintOf(0xa9a59a));
    } else posts(2.6, 0.1, height, dark);
  } else if (style === 'brick') {
    at.box(0.26, height - 0.2, length, 0, 0, 0, color);
    at.box(0.36, 0.08, length, 0, height - 0.2, 0, paintOf(0x9a9488));
    posts(3.6, 0.46, height + 0.1, paintOf(0xc8743c));
    posts(3.6, 0.56, 0.1, dark);
  } else if (style === 'boards') {
    // Old boards of different heights, without paint
    each(0.17, (z, piece, i) => at.box(0.03, height - 0.15 + Math.sin(i * 5.3) * 0.07, piece - 0.02, 0.03, 0.05, z, color.clone().multiplyScalar(0.86 + ((i * 37) % 11) * 0.025)));
    for (const y of [0.4, height - 0.4]) at.box(0.06, 0.09, length, -0.03, y, 0, dark);
    posts(2.8, 0.13, height, dark);
  } else if (style === 'pickets') {
    each(0.19, (z, _, i) => at.box(0.04, height - 0.12 - (i % 2) * 0.05, 0.12, 0.03, 0.12, z, i % 5 ? color : color.clone().multiplyScalar(0.88)));
    for (const y of [0.4, height - 0.35]) at.box(0.05, 0.08, length, -0.03, y, 0, dark);
    at.box(0.12, 0.06, length, 0, height, 0, paintOf(0xd8c25a));
    posts(3, 0.12, height, dark);
  } else if (style === 'iron') {
    each(0.17, (z, piece, i) => {
      // The tops go up and down in arcs between the posts
      const arc = Math.sin((((i * piece) % 2.6) / 2.6) * Math.PI) * 0.25;
      at.box(0.025, height - 0.35 + arc, 0.025, 0, 0.1, z, color);
    });
    for (const y of [0.25, height - 0.4]) at.box(0.04, 0.05, length, 0, y, 0, color);
    posts(2.6, 0.11, height, color);
  } else if (style === 'concrete') {
    each(3, (z, piece) => {
      at.box(0.14, height, piece - 0.12, 0, 0, z, color);
      for (const y of [0.35, 1.25]) at.box(0.2, 0.6, piece - 0.8, 0, y, z, color.clone().multiplyScalar(0.93));
    });
    posts(3, 0.24, height + 0.1, dark);
  } else {
    posts(3.4, 0.07, height, color);
    const [tx, tz] = [(bx - ax) / length, (bz - az) / length];
    for (let y = 0.1; y <= height; y += 0.29) net.push(ax, y, az, bx, y, bz);
    for (let d = 0; d < length; d += 0.29) net.push(ax + tx * d, 0.05, az + tz * d, ax + tx * d, height, az + tz * d);
  }
}

/** Goals, climbing frames, the school's crossing signs and the flag. */
function createSports(): Mesh {
  const mesh = new MeshBuilder();
  const { along: a, out: o, length } = PITCH;
  const angle = STREET_ANGLE;
  for (const s of [-1, 1]) {
    // Local +Z runs along the street
    const goal = new Turned(mesh, ...onStreet(a + s * (length / 2 - 0.7), o), angle);
    for (const x of [-1.5, 1.5]) goal.box(0.08, 2, 0.08, x, 0, 0, WHITE);
    goal.box(3.08, 0.08, 0.08, 0, 2, 0, WHITE);
    for (const x of [-1.5, 1.5]) goal.box(0.05, 0.05, 1, x, 0, s * 0.5, WHITE);
  }
  const [blue, yellow] = [paintOf(0x2f6fb5), paintOf(0xe8c02c)];
  const bars = new Turned(mesh, ...onStreet(109, 107), angle);
  for (const x of [-4, -1.4, 1.2, 3.8]) for (const z of [-0.7, 0.7]) bars.box(0.09, 2.6, 0.09, x, 0, z, x < 0 ? blue : yellow);
  for (const z of [-0.7, 0.7]) bars.box(7.9, 0.08, 0.08, -0.1, 2.55, z, yellow);
  for (let x = -4; x <= 3.8; x += 0.52) bars.box(0.05, 0.05, 1.4, x, 2.56, 0, blue);
  for (const y of [0.5, 1, 1.5, 2]) bars.box(0.06, 0.06, 1.4, -4, y, 0, yellow);
  for (const [d, out] of [[-3.2, 4.45], [3.2, -4.7]]) {
    const sign = new Turned(mesh, ...onStreet(CROSSING + d, out), angle);
    sign.box(0.07, 2.7, 0.07, 0, 0, 0, paintOf(0xb4b6b6));
    for (const z of [-0.05, 0.05]) {
      sign.box(0.66, 0.66, 0.03, 0, 2.05, z, blue);
      const f = z + Math.sign(z) * 0.02;
      mesh.triangle(sign.at(-0.26, 2.12, f), sign.at(0.26, 2.12, f), sign.at(0, 2.62, f), WHITE);
    }
  }
  const flag = new Turned(mesh, ...onStreet(317, 15), angle);
  flag.box(0.09, 8, 0.09, 0, 0, 0, WHITE);
  flag.box(0.03, 0.55, 1.7, 0, 7.35, 0.9, paintOf(0x2a62b8));
  flag.box(0.03, 0.55, 1.7, 0, 6.8, 0.9, paintOf(0xf2cc2e));
  const built = new Mesh(mesh.build(), solid());
  built.castShadow = true;
  return built;
}

/** A house of bricks with a slate roof, and windows in white frames. */
const brickHouse = (wall: number, roof: number, { steep = 0.42, frames = 0xf1eee6, attic = true } = {}) => (mesh: MeshBuilder, { outline: o, height }: Block, { masonry, roofs }: BuildingParts): Object3D[] => {
  const [w, d] = [Math.hypot(o[2] - o[0], o[3] - o[1]), Math.hypot(o[4] - o[2], o[5] - o[3])];
  // The first corner is at the back on the left, the last one at the front
  const angle = Math.atan2(o[6] - o[0], o[7] - o[1]);
  const [at, walls] = [turnedTo(mesh, o, angle), turnedTo(masonry, o, angle)];
  at.box(w + 0.2, 0.55, d + 0.2, 0, 0, 0, paintOf(0x86817a));
  walls.box(w, height, d, 0, 0, 0, paintOf(wall));
  walls.roof(w, d, height, d * steep, 0.55, paintOf(roof), paintOf(wall), roofs);
  if (attic) at.box(0.6, 1.5, 0.6, w * 0.2, height + d * steep * 0.6, -d * 0.12, paintOf(0x8c5240));
  const tall = Math.min(1.5, height - 1.5);
  for (const side of [0, 1]) for (const x of [-w * 0.3, 0, w * 0.3]) windowAt(at, side, d / 2, x, 1, 1.4, tall, paintOf(frames));
  for (const side of [2, 3]) {
    if (d > 5) for (const z of [-d * 0.24, d * 0.24]) windowAt(at, side, w / 2, z, 1, 1.3, tall, paintOf(frames));
    if (attic) windowAt(at, side, w / 2, 0, height + 0.7, 1, 1, paintOf(frames));
  }
  return [];
};

const BUILDINGS: Record<NonNullable<Block['style']>, (mesh: MeshBuilder, block: Block, parts: BuildingParts) => Object3D[]> = {
  // Made up until there are photos of its front: a school of the 1970s
  school: (mesh, block) => {
    addBlock(mesh, { ...block, height: 7 }, { wall: 0xe8dfc8, plinth: 0x8b5a4c, edge: 0x9a6a58 });
    const at = new Turned(mesh, ...onStreet(104, 27.6), STREET_ANGLE - Math.PI / 2);
    // Local +Z looks at the street
    at.box(7, 0.25, 3.4, 0, 3, 1.6, paintOf(0x9a6a58));
    for (const x of [-3.1, 3.1]) at.box(0.3, 3, 0.3, x, 0, 3, WHITE);
    at.box(7.4, 0.3, 4, 0, 0, 1.8, paintOf(0xb5b0a4));
    at.box(3.2, 2.6, 0.5, 0, 0.3, 0, paintOf(0x6b4632));
    return [sign('ШКОЛА', 3.6, 0.7, 104, 24.4, 3.7, '#2b5da0')];
  },
  // Made up too, except where it stands
  townhall: (mesh, block) => {
    addBlock(mesh, { ...block, height: 7 }, { wall: 0xefe6cf, plinth: 0x77706a, edge: 0x7b3f35 });
    const at = new Turned(mesh, ...onStreet(332.6, 23.2), STREET_ANGLE - Math.PI / 2);
    at.box(5.4, 0.25, 2.8, 0, 3, 1.3, paintOf(0x7b3f35));
    for (const x of [-2.4, 2.4]) at.box(0.28, 3, 0.28, x, 0, 2.4, WHITE);
    at.box(5.8, 0.3, 3.2, 0, 0, 1.5, paintOf(0xb5b0a4));
    at.box(2, 2.5, 0.5, 0, 0.3, 0, paintOf(0x5b4032));
    return [sign('СТАРОСТАТ', 3.8, 0.7, 332.6, 20.4, 3.7, '#2b5da0'), sign('ПОШТА', 2.2, 0.55, 341, 22.3, 3, '#c79a16')];
  },
  shop,
  garages: (mesh, { outline, height }) => {
    const at = turnedTo(mesh, outline, -Math.PI / 2);
    const [w, d] = [10.6, 9];
    at.box(w, height, d, 0, 0, 0, paintOf(0xcfc6b2));
    slope(mesh, at, -w / 2 - 0.2, w / 2 + 0.2, d / 2 + 0.7, height - 0.1, -d / 2 - 0.2, height + 1, paintOf(0xa8402f));
    for (const [x, color] of [[-3.5, 0xb9cdb2], [0, 0x9fb894], [3.5, 0x8a5a45]]) {
      at.pane(0, d / 2 + 0.03, x, 0.05, 2.9, 2.35, paintOf(color));
      at.pane(0, d / 2 + 0.05, x, 0.05, 0.06, 2.35, DARK);
    }
    return [];
  },
  'red-roof': (mesh, { outline }) => {
    // Its long side is along the street
    const [ax, az, , , cx, cz] = outline;
    const at = new Turned(mesh, (ax + cx) / 2, (az + cz) / 2, Math.atan2(405.8 - 385.6, -277.8 + 288.6) + Math.PI / 2);
    const [w, d] = [22.9, 13.1];
    at.box(w + 0.2, 0.6, d + 0.2, 0, 0, 0, paintOf(0x7d766c));
    at.box(w, 3.8, d, 0, 0, 0, paintOf(0xe6cd92));
    at.roof(w, d, 3.8, 4, 0.6, paintOf(0x8f3a34), WHITE);
    for (const side of [0, 1]) for (const x of [-8.5, -4.5, 0, 4.5, 8.5]) windowAt(at, side, d / 2, x, 1.1, 1.6, 1.5);
    for (const side of [2, 3]) for (const z of [-3, 3]) windowAt(at, side, w / 2, z, 1.1, 1.5, 1.5);
    return [];
  },
  factory: (mesh, { outline, height }) => {
    const at = turnedTo(mesh, outline, Math.PI / 2);
    const [w, d] = [50, 27];
    const wall = paintOf(0xe3d8b4);
    at.box(w, height, d, 0, 0, 0, wall);
    at.box(w + 0.2, 1.1, d + 0.2, 0, 0, 0, paintOf(0x9b978c));
    at.roof(w, d, height, 2.9, 0.5, paintOf(0x8d9092), wall);
    // Side 3 is the end that looks at the pond: two big windows with many panes, a few broken
    const many = (side: number, out: number, along: number, width: number) => {
      at.pane(side, out + 0.04, along, 2.6, width + 0.3, 3, WHITE);
      const count = Math.round(width / 0.85);
      for (let i = 0; i < count; i++) {
        for (let k = 0; k < 3; k++) {
          const tone = (i * 7 + k * 5 + Math.round(along)) % 6 === 0 ? DARK : GLASS;
          at.pane(side, out + 0.07, along + ((i + 0.5) / count - 0.5) * width, 2.75 + k * 0.93, width / count - 0.1, 0.83, tone);
        }
      }
    };
    many(3, w / 2, -3.4, 4.6);
    many(3, w / 2, 3.4, 4.6);
    for (const side of [0, 1]) for (let x = -20; x <= 20; x += 8) many(side, d / 2, x, 5);
    at.pane(0, d / 2 + 0.12, 16, 0, 4.4, 4.6, paintOf(0x5c6b66));
    return [];
  },
  'white-brick': brickHouse(0xebe6da, 0x6f6d68, { steep: 0.46 }),
  outbuilding: brickHouse(0xe3ddcf, 0x9a9b97, { steep: 0.2, attic: false }),
  'orange-brick': brickHouse(0xc98348, 0x8d7763),
  'yellow-brick': brickHouse(0xc79a62, 0x8f9896, { frames: 0x7fb3b0 }),
  // Steep steel sheets below, slate on top, and a white wall with small dark windows
  'metal-shed': (mesh, { outline: o, height: h }, { masonry, roofs }) => {
    const angle = Math.atan2(o[6] - o[0], o[7] - o[1]);
    const [at, walls, cover] = [mesh, masonry, roofs].map((m) => turnedTo(m, o, angle));
    const [w, d, knee, top] = [8.8, 5.6, h + 1.75, h + 2.65];
    const [white, steel, slate] = [paintOf(0xe9e4d6), paintOf(0xa7afb0), paintOf(0x7f8272)];
    at.box(w, h, d, 0, 0, 0, white);
    for (const s of [-1, 1]) {
      const edge = (y: number, z: number, x: number) => cover.at(x * (w / 2 + 0.3), y, s * z);
      roofs.quad(edge(h - 0.1, d / 2 + 0.35, -1), edge(h - 0.1, d / 2 + 0.35, 1), edge(knee, d / 2 - 0.45, 1), edge(knee, d / 2 - 0.45, -1), steel);
      roofs.quad(edge(knee - 0.03, d / 2 - 0.25, -1), edge(knee - 0.03, d / 2 - 0.25, 1), edge(top, 0, 1), edge(top, 0, -1), slate);
      // The brick end walls
      const end = (y: number, z: number) => walls.at((s * w) / 2, y, z);
      masonry.quad(end(h, -d / 2), end(h, d / 2), end(knee, d / 2 - 0.5), end(knee, -d / 2 + 0.5), white);
      masonry.triangle(end(knee, -d / 2 + 0.5), end(knee, d / 2 - 0.5), end(top - 0.05, 0), white);
      windowAt(at, s > 0 ? 2 : 3, w / 2, 0, h + 0.5, 0.9, 1.1);
    }
    for (const x of [-2.6, 0.2]) {
      at.pane(0, d / 2 + 0.04, x, 1.25, 1.3, 0.8, paintOf(0x4a3a34));
      at.pane(0, d / 2 + 0.06, x, 1.33, 1.14, 0.64, GLASS);
    }
    at.pane(0, d / 2 + 0.04, 2.9, 0, 1.2, 2.05, paintOf(0x4a3a34));
    return [];
  },
  'boiler-house': (mesh, { outline, height }) => {
    const at = turnedTo(mesh, outline, 0);
    at.box(13, height, 11, 0, 0, 0, paintOf(0xc9b79a));
    at.roof(13, 11, height, 2.6, 0.5, paintOf(0x8a8c8c), paintOf(0xc9b79a));
    for (const side of [0, 1]) for (const x of [-4, 0, 4]) windowAt(at, side, 5.5, x, 1.3, 1.5, 1.6);
    at.box(0.55, 13, 0.55, 3.5, 0, -1.5, paintOf(0x5e4a42));
    return [];
  },
};

/** The yellow shop on the corner, as in the photo: red roof, two pointed dormers, and an awning over the pavement. */
function shop(mesh: MeshBuilder): Object3D[] {
  // Local +Z looks at Zavodska, and local +X is north
  const at = new Turned(mesh, 490, -307.3, -Math.PI / 2);
  const [w, d, h, rise] = [24.2, 14, 5.6, 3.3];
  const [yellow, orange, red, green, lime] = [0xf0d02a, 0xe09a1c, 0xa23a30, 0x2d5a3c, 0xd2cf45].map(paintOf);
  at.box(w, h, d, 0, 0, 0, yellow);
  at.box(w + 0.1, 0.5, d + 0.1, 0, 0, 0, paintOf(0x7d766c));
  for (const side of [2, 3]) at.pane(side, w / 2 + 0.03, 0, 0.5, d, h - 0.5, orange);
  at.roof(w, d, h, rise, 0.6, red, orange);
  // The low part at the back
  at.box(w, 3.4, 7, 0, 0, -10.5, paintOf(0xcfc6b2));
  slope(mesh, at, -w / 2, w / 2, -d / 2, 4.2, -14.2, 3.4, red);
  // Upper floor
  for (const x of [-9.5, -6.5, 9.5]) windowAt(at, 0, d / 2, x, 3.95, 1.2, 1.2);
  for (const x of [0.4, 5.2]) {
    const [front, back] = [d / 2 + 0.12, 1.5];
    at.box(2.2, 2.2, 0.3, x, 3.6, d / 2, WHITE);
    at.pane(0, front + 0.06, x, 4, 1.2, 1.3, GLASS);
    const [l, r, top] = [x - 1.35, x + 1.35, 8.4];
    mesh.triangle(at.at(l, 5.7, front + 0.1), at.at(r, 5.7, front + 0.1), at.at(x, top, front + 0.1), green);
    mesh.quad(at.at(l, 5.6, front + 0.3), at.at(l, 5.6, back), at.at(x, top, back), at.at(x, top + 0.1, front + 0.3), green);
    mesh.quad(at.at(r, 5.6, back), at.at(r, 5.6, front + 0.3), at.at(x, top + 0.1, front + 0.3), at.at(x, top, back), green);
  }
  // Awnings: green and yellow over the door, red further on
  slope(mesh, at, 0, 11.6, d / 2 + 3, 2.75, d / 2, 3.7, lime);
  slope(mesh, at, 9.6, 11.8, d / 2 + 3.02, 2.8, d / 2, 3.75, green);
  slope(mesh, at, -12, -0.2, d / 2 + 2.6, 2.75, d / 2, 3.6, red);
  for (const x of [-11.8, -6, -0.2, 6, 11.4]) at.box(0.1, 2.75, 0.1, x, 0, d / 2 + 2.5, DARK);
  // Doors, windows and shutters below
  for (const [x, width, color] of [[-10, 2.4, 0x3f6b48], [-7, 2.4, 0xeceae0], [-3.6, 3, 0xf4dc3c], [2, 2.4, 0x33433b], [8.8, 3, 0xb9b35a]]) at.pane(0, d / 2 + 0.04, x, 0.1, width, 2.5, paintOf(color));
  windowAt(at, 0, d / 2, 5.4, 0.9, 2.6, 1.6);
  windowAt(at, 2, w / 2, 0.5, 5.9, 1.6, 1);
  const name = board('ПРОДУКТИ', 3, 0.7, '#2c8a4b', '#ffffff');
  const [x, y, z] = at.at(2.8, 5.35, d / 2 + 0.4);
  name.position.set(x, y, z);
  name.rotation.y = -Math.PI / 2;
  return [name];
}

/** In the space of a rectangle made by the map, at its middle. */
function turnedTo(mesh: MeshBuilder, o: number[], angle: number): Turned {
  return new Turned(mesh, (o[0] + o[4]) / 2, (o[1] + o[5]) / 2, angle);
}

function windowAt(at: Turned, side: number, out: number, along: number, y: number, w: number, h: number, frame = WHITE): void {
  at.pane(side, out + 0.04, along, y, w, h, frame);
  for (const s of [-1, 1]) at.pane(side, out + 0.07, along + s * w * 0.235, y + 0.1, w * 0.4, h - 0.2, GLASS);
}

/** A thin roof from a front edge to a back edge. */
function slope(mesh: MeshBuilder, at: Turned, x0: number, x1: number, front: number, low: number, back: number, high: number, color: Color): void {
  const face = (drop: number, shade: Color) => mesh.quad(at.at(x0, low - drop, front), at.at(x1, low - drop, front), at.at(x1, high - drop, back), at.at(x0, high - drop, back), shade);
  face(0, color);
  mesh.quad(at.at(x0, low - 0.18, front), at.at(x1, low - 0.18, front), at.at(x1, low, front), at.at(x0, low, front), color.clone().multiplyScalar(0.8));
}

function sign(text: string, w: number, h: number, along: number, out: number, y: number, back: string): Object3D {
  const face = board(text, w, h, back, '#ffffff');
  const [x, z] = onStreet(along, out);
  face.position.set(x, y, z);
  face.rotation.y = STREET_ANGLE - Math.PI / 2;
  return face;
}

function createTrees(): InstancedMesh[] {
  const ring = (count: number, put: (sin: number, cos: number, i: number) => Clump) =>
    Array.from({ length: count }, (_, i) => put(Math.sin((i / count) * Math.PI * 2), Math.cos((i / count) * Math.PI * 2), i));
  const trunk = (top: number, bottom: number, h: number, color: number) => wood(paint(new CylinderGeometry(top, bottom, h, 7).translate(0, h / 2, 0), color));
  const shapes: Record<TreeKind, () => BufferGeometry> = {
    // Branches hang down almost to the ground
    willow: () => growing([
      trunk(0.3, 0.55, 8, 0x6d6252),
      leaves([
        { x: 0, y: 9.6, z: 0, radius: 3.2, color: 0x7f9862 }, { x: 1.2, y: 11.6, z: 0.4, radius: 2.4, color: 0x8ba36c },
        ...ring(7, (s, c, i) => ({ x: s * 2.9, y: 8 + (i % 2) * 0.8, z: c * 2.9, radius: 2.1, tall: 1.3, color: i % 2 ? 0x74905a : 0x829b66 })),
      ], 30, 1.9, 5),
      leaves(ring(12, (s, c, i) => ({ x: s * 4, y: 4.9 + (i % 3) * 0.5, z: c * 4, radius: 1.05, tall: 2.4, color: i % 2 ? 0x6c8853 : 0x7c9660 })), 16, 1.05, 6, 2.6),
    ]),
    spruce: () => growing([
      trunk(0.12, 0.3, 10, 0x5e4a3a),
      ...Array.from({ length: 9 }, (_, i) => wood(paint(new ConeGeometry(2.2 - i * 0.23, 1.9, 9).rotateY(i).translate(0, 1.7 + i * 1.08, 0), i % 2 ? 0x2b4a33 : 0x31533a))),
      leaves(Array.from({ length: 9 }, (_, i) => ({ x: 0, y: 1.5 + i * 1.08, z: 0, radius: 2.8 - i * 0.29, tall: 0.22, color: i % 2 ? 0x35593d : 0x3f6647 })), 26, 1.25, 7),
    ]),
    maple: () => growing([
      trunk(0.12, 0.28, 5.5, 0x6d5a48),
      leaves([
        { x: 0, y: 5.2, z: 0, radius: 2, color: 0x648a3c }, { x: 0, y: 7, z: 0.2, radius: 1.6, color: 0x7ca04a },
        ...ring(5, (s, c, i) => ({ x: s * 1.6, y: 4.5 + (i % 2) * 0.8, z: c * 1.6, radius: 1.4, color: i % 2 ? 0x587d36 : 0x719643 })),
      ], 26, 1.35, 8),
    ]),
    bush: () => growing([
      trunk(0.04, 0.08, 1.2, 0x5e4a3a),
      leaves([
        { x: 0, y: 1.1, z: 0, radius: 1.2, color: 0x5f8238 }, { x: 0.9, y: 0.8, z: 0.3, radius: 0.9, color: 0x6d9142 }, { x: -0.8, y: 0.9, z: -0.3, radius: 0.95, color: 0x567634 },
        { x: 0.1, y: 2, z: -0.2, radius: 0.8, color: 0x7a9c4c },
      ], 24, 0.95, 9),
    ]),
    // Tall and loose, with bare wood below
    poplar: () => growing([
      trunk(0.16, 0.42, 11, 0x75685a),
      leaves([
        { x: 0, y: 12.4, z: 0, radius: 1.9, color: 0x7f9a4e }, { x: 0.5, y: 10.3, z: 0.3, radius: 2.3, color: 0x6f8c45 }, { x: -1.6, y: 9, z: -0.4, radius: 1.8, color: 0x7b964b },
        { x: 1.7, y: 8, z: -0.6, radius: 1.7, color: 0x66823f }, { x: -0.6, y: 6.6, z: 1.3, radius: 1.6, color: 0x6f8c45 }, { x: 0.4, y: 5.6, z: -1.2, radius: 1.3, color: 0x5f7b3b },
      ], 34, 1.3, 12),
    ]),
    oak: () => growing([
      trunk(0.25, 0.5, 8, 0x5b4e42),
      leaves([
        { x: 0, y: 8, z: 0, radius: 3.1, color: 0x6f8f3e }, { x: 0, y: 11, z: 0, radius: 2.4, color: 0x86a34c },
        ...ring(6, (s, c, i) => ({ x: s * 2.9, y: 7 + (i % 2) * 1.6, z: c * 2.9, radius: 2.1, color: i % 2 ? 0x648338 : 0x7b9944 })),
      ], 38, 1.4, 13),
    ]),
    // Whitewashed trunk
    apple: () => growing([
      trunk(0.15, 0.2, 1.5, 0xecebe4), wood(paint(new CylinderGeometry(0.07, 0.14, 2.6, 6).translate(0, 2.7, 0), 0x6b5a4a)),
      leaves([
        { x: 0, y: 3.4, z: 0, radius: 1.5, color: 0x6c9140 }, { x: 0.9, y: 2.7, z: 0.4, radius: 1.1, color: 0x7aa04a }, { x: -0.9, y: 2.9, z: -0.3, radius: 1.1, color: 0x5f8539 },
        { x: 0.1, y: 4.7, z: 0, radius: 1, color: 0x82a650 },
      ], 24, 1, 14),
    ]),
    spirea: () => growing([
      leaves([{ x: 0, y: 1, z: 0, radius: 1.2, color: 0x5f8238 }, { x: 0.8, y: 0.8, z: 0, radius: 1, color: 0x6a8c40 }], 18, 0.9, 15),
      leaves([
        { x: 0, y: 1.5, z: 0, radius: 1.3, color: 0xf4f3ea }, { x: 0.9, y: 1.1, z: 0.3, radius: 1, color: 0xeceee0 }, { x: -0.8, y: 1.1, z: -0.3, radius: 1, color: 0xf4f3ea },
      ], 24, 0.6, 16),
    ]),
    flowers: () => growing([
      leaves([{ x: 0, y: 0.25, z: 0, radius: 0.5, color: 0x4f7a3a }], 16, 0.45, 17),
      leaves([{ x: 0, y: 0.62, z: 0, radius: 0.55, tall: 0.4, color: 0xd98aa6 }], 20, 0.3, 18),
    ]),
    // Wild vines over the green fence, red as in the photo
    vine: () => growing([leaves([
      { x: 0, y: 1.5, z: 0, radius: 0.75, color: 0x9c2f35 }, { x: 0.5, y: 0.8, z: 0.2, radius: 0.65, color: 0xb0453a }, { x: -0.4, y: 0.7, z: 0.25, radius: 0.65, color: 0x7d2b34 },
      { x: 0.2, y: 2.1, z: 0, radius: 0.45, color: 0x6f8a3c },
    ], 26, 0.62, 10)]),
  };
  const post = new Object3D();
  return (Object.keys(shapes) as TreeKind[]).map((kind) => {
    const list = CENTRE_TREES.filter((t) => t.kind === kind);
    const mesh = new InstancedMesh(shapes[kind](), leafMaterial(), list.length);
    list.forEach(({ x, z, scale, turn }, i) => {
      post.position.set(x, -0.05, z);
      post.rotation.y = turn;
      post.scale.setScalar(scale);
      post.updateMatrix();
      mesh.setMatrixAt(i, post.matrix);
      mesh.setColorAt(i, new Color().setScalar(0.88 + ((turn * 5) % 1) * 0.22));
    });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  });
}
