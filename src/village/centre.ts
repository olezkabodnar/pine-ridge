import { createRandom } from '../core/math';
import { FRANKA_BUILDINGS, FRANKA_FENCES, FRANKA_PAVING, FRANKA_RESERVED, FRANKA_TREES } from './franka';

/**
 * The middle of Babyntsi, from the school to the village hall, and the factory behind the pond.
 * Placed by hand from photos, on top of what OpenStreetMap has. North is +Z and east is -X.
 */

export type BuildingStyle = 'school' | 'townhall' | 'shop' | 'garages' | 'red-roof' | 'factory' | 'boiler-house' | 'metal-shed' | 'white-brick' | 'outbuilding' | 'orange-brick' | 'yellow-brick';
export type Surface = 'tiles' | 'border' | 'concrete' | 'turf' | 'lawn' | 'sand' | 'soil' | 'patch';
export type FenceStyle = 'sheet' | 'pickets' | 'iron' | 'net' | 'concrete' | 'brick' | 'boards';
export type TreeKind = 'willow' | 'spruce' | 'maple' | 'bush' | 'vine' | 'poplar' | 'oak' | 'apple' | 'spirea' | 'flowers';

export interface Paving { outline: number[]; surface: Surface }
export interface CentreFence { points: number[]; style: FenceStyle; color: number; height: number; /** Of the other side, and of brick posts. */ back?: number; posts?: number }
export interface CentreTree { x: number; z: number; kind: TreeKind; scale: number; turn: number }
export interface CentreBuilding { x: number; z: number; angle: number; width: number; depth: number; height: number; style: BuildingStyle }

export const HARD_SURFACES: ReadonlySet<Surface> = new Set<Surface>(['tiles', 'border', 'concrete']);
/** Bushes and vines give way. */
export const TREE_RADIUS: Record<TreeKind, number> = { willow: 0.5, spruce: 0.3, maple: 0.3, bush: 0, vine: 0, poplar: 0.45, oak: 0.5, apple: 0.2, spirea: 0, flowers: 0 };
/** On these main roads the poles stand on the other side. */
export const POLES_ACROSS: ReadonlySet<string> = new Set(['вулиця Незламності']);

const CORNER = { x: 449.3, z: -290.3 };
/** Nezlamnosti Street, from the corner with Zavodska to the village hall. */
const [DX, DZ] = [-0.858, -0.5136];
export const STREET_ANGLE = Math.atan2(DX, DZ);

/** A place `along` the street from the corner, and `out` metres from its middle, towards the school. */
export function onStreet(along: number, out: number): [number, number] {
  return [CORNER.x + DX * along + DZ * out, CORNER.z + DZ * along - DX * out];
}
const strip = (a0: number, a1: number, o0: number, o1: number) => [...onStreet(a0, o0), ...onStreet(a1, o0), ...onStreet(a1, o1), ...onStreet(a0, o1)];
const line = (...points: [number, number][]) => points.flatMap(([a, o]) => onStreet(a, o));
const rect = (x0: number, x1: number, z0: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1];

/** Mapped buildings that are drawn in their own way: any point inside them. */
export const STYLED: { x: number; z: number; style: BuildingStyle }[] = [
  { x: 350, z: -308, style: 'school' },
  { x: 147, z: -435, style: 'townhall' },
  { x: 493, z: -307, style: 'shop' },
  { x: 399, z: -289, style: 'red-roof' },
];

export const PITCH = { along: 80, out: 108, length: 40, width: 21 };
/** A bank of concrete plates below the factory. Along it: x and z of the water's edge, of its top, and of its far foot. */
export const DAM: number[][] = [
  [486.8, -942.5, 489.4, -945.6, 491.3, -947.9],
  [423.1, -996, 421.6, -1001.6, 420.6, -1004.8],
  [411.7, -971, 407.9, -972.7, 405.1, -974],
];

export const CROSSING = 104;
export const STREET_LENGTH = 361;

/** Nothing made up is put here. */
export const RESERVED: number[][] = [
  strip(0, 364, -10, 9),
  strip(5, 62, 0, 34),
  strip(58, 150, 0, 122),
  strip(300, 364, 0, 45),
  rect(454, 512, -326, -278),
  rect(424, 449, -286, -208),
  rect(300, 418, -1095, -1002),
  rect(396, 506, -1004, -824),
  ...FRANKA_RESERVED,
];

export const PAVING: Paving[] = [
  // Behind the school fence
  { surface: 'lawn', outline: strip(62, 148, 7, 27) },
  { surface: 'lawn', outline: strip(302, 360, 7, 40) },
  // The pavement: yellow tiles with a dark red edge
  { surface: 'tiles', outline: strip(7, STREET_LENGTH, 4.6, 6.7) },
  { surface: 'border', outline: strip(7, STREET_LENGTH, 4.15, 4.62) },
  { surface: 'border', outline: strip(7, STREET_LENGTH, 6.68, 6.9) },
  // The school yard and the way in
  { surface: 'tiles', outline: strip(84, 133, 14, 27.5) },
  { surface: 'border', outline: strip(84, 133, 12, 14.02) },
  { surface: 'tiles', outline: strip(100, 108, 6.88, 12.02) },
  // In front of the village hall
  { surface: 'tiles', outline: strip(313, 353, 6.88, 23.5) },
  // The path along Zavodska, and the yard of the shop
  { surface: 'concrete', outline: rect(440.8, 443, -284, -212) },
  { surface: 'concrete', outline: [453.6, -286, 482.9, -282, 482.7, -320, 459.4, -320] },
  // Sports ground
  { surface: 'sand', outline: strip(102, 118, 97, 119) },
  { surface: 'turf', outline: strip(PITCH.along - PITCH.length / 2, PITCH.along + PITCH.length / 2, PITCH.out - PITCH.width / 2, PITCH.out + PITCH.width / 2) },
  // The factory yard
  { surface: 'concrete', outline: rect(326, 410, -1084, -1019) },
  // The sandy bank across the water
  { surface: 'sand', outline: [400.4, -852, 437.5, -831.5, 470.1, -825.6, 478, -842, 473, -836, 437, -835.5, 400.4, -856.2] },
  ...FRANKA_PAVING,
];

const GREEN = 0x1f6b4a;
const BROWN = 0x5a3a34;
export const CENTRE_FENCES: CentreFence[] = [
  // North side: the corner house, the school, then green sheets half under wild vines
  { style: 'sheet', color: 0xe6e8ea, height: 2, points: [440.4, -212, 440.4, -272] },
  { style: 'sheet', color: 0x8a3b35, height: 1.8, points: line([24, 7.6], [60, 7.6]) },
  { style: 'iron', color: 0x2c3230, height: 1.7, points: line([62, 26], [62, 7.4], [100, 7.4]) },
  { style: 'iron', color: 0x2c3230, height: 1.7, points: line([108, 7.4], [148, 7.4], [148, 26]) },
  { style: 'sheet', color: GREEN, height: 1.8, points: line([152, 8.2], [212, 8.2]) },
  { style: 'sheet', color: 0x2f4f7d, height: 1.7, points: line([256, 8.2], [299, 8.2]) },
  // South side: a blue picket fence with a dark red gate across from the school, then dark ones behind the bushes
  { style: 'sheet', color: BROWN, height: 1.8, points: line([10, -7.6], [84, -7.6]) },
  { style: 'pickets', color: 0x3f6fae, height: 1.45, points: line([88, -7.6], [106, -7.6]) },
  { style: 'sheet', color: 0x7c2733, height: 1.9, points: line([106, -7.6], [111.5, -7.6]) },
  { style: 'pickets', color: 0x3f6fae, height: 1.45, points: line([111.5, -7.6], [134, -7.6]) },
  { style: 'sheet', color: BROWN, height: 1.8, points: line([138, -8.4], [262, -8.4]) },
  { style: 'sheet', color: 0x4b6b52, height: 1.7, points: line([268, -8], [350, -8]) },
  // Round the pitch, open towards the school
  { style: 'net', color: 0x1d5a3c, height: 3, points: line([70, 96.6], [59.2, 96.6], [59.2, 119.4], [100.8, 119.4], [100.8, 96.6], [78, 96.6]) },
  { style: 'concrete', color: 0xa9a79f, height: 2.2, points: [326, -1019, 392, -1019] },
  { style: 'concrete', color: 0xa9a79f, height: 2.2, points: [326, -1019, 326, -1084] },
  ...FRANKA_FENCES,
];

export const CENTRE_BUILDINGS: CentreBuilding[] = [
  // Low garages beside the shop
  { style: 'garages', x: 488.5, z: -289.6, angle: -Math.PI / 2, width: 10.6, depth: 9, height: 2.7 },
  // Its end wall looks at the pond
  { style: 'factory', x: 362, z: -1054, angle: Math.PI / 2, width: 50, depth: 27, height: 6.6 },
  { style: 'boiler-house', x: 396, z: -1040, angle: 0, width: 13, depth: 11, height: 4.4 },
  ...FRANKA_BUILDINGS,
];

function plant(): CentreTree[] {
  const random = createRandom(2021);
  const list: CentreTree[] = [];
  const put = (kind: TreeKind, [x, z]: [number, number], scale: number) => list.push({ kind, x, z, scale: scale * (0.9 + random() * 0.2), turn: random() * Math.PI * 2 });
  /** Something every few metres, a little out of line. */
  const row = (kind: TreeKind, a0: number, a1: number, out: number, every: number, scale: number) => {
    for (let a = a0; a <= a1; a += every * (0.75 + random() * 0.5)) put(kind, onStreet(a, out + random() * 0.8), scale);
  };
  // The big willows on the way to the village hall
  for (const [a, o] of [[222, 11.5], [231, 13], [240, 11], [249, 12.5]]) put('willow', onStreet(a, o), 1.05);
  put('willow', onStreet(66, 122), 0.9);
  row('vine', 194, 214, 8, 1.5, 1);
  row('bush', 150, 192, 9.6, 3.4, 1.1);
  row('bush', 214, 254, 9.2, 3, 0.9);
  row('maple', 258, 296, 11, 9, 1.05);
  // Thick green on the other side, right up to the road
  row('bush', 140, 262, -7.6, 2.3, 1.15);
  row('maple', 144, 262, -11.5, 8, 0.95);
  row('bush', 270, 346, -9.8, 4, 1);
  row('maple', 14, 82, -11.5, 13, 0.9);
  row('maple', 66, 94, 10, 9, 1);
  row('maple', 114, 146, 10, 9, 1);
  // Behind the pitch
  for (let a = 56; a < 120; a += 5) put('bush', onStreet(a, 121 + random() * 2), 1.7);
  for (const [a, o] of [[307, 12], [307, 20], [358, 20]]) put('spruce', onStreet(a, o), 0.9);
  // Zavodska: spruces behind the white fence, and the tree by the shop
  for (const [x, z] of [[436.5, -270], [432, -274.5], [435, -280], [429, -268]]) put('spruce', [x, z], 1.25);
  put('maple', [463.5, -324], 1.25);
  for (let x = 330; x < 408; x += 9) put('bush', [x, -1015 + random() * 2], 0.8);
  for (const [x, z] of [[400, -985], [399, -998], [500, -950], [494, -962]]) put('bush', [x, z], 1);
  return list;
}
export const CENTRE_TREES: CentreTree[] = [...plant(), ...FRANKA_TREES];
