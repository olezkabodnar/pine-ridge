import type { CentreBuilding, CentreFence, CentreTree, Paving, TreeKind } from './centre';
import { createRandom } from '../core/math';

/**
 * Ivana Franka Street, placed by hand from photos: a yard with a blue fence, the street around it, the bend at the bus stop,
 * and a piece of the old street nearer the middle of the village.
 */

/** A straight piece of street: a place `along` it, and `out` metres from its middle. */
const frame = (x: number, z: number, dx: number, dz: number, side: 1 | -1) =>
  (along: number, out: number): [number, number] => [x + dx * along + dz * side * out, z + dz * along - dx * side * out];

/** The main road. Along is north, and out is west, where the yard is. */
export const onFranka = frame(845.9, 1703.3, 0.457, 0.889, 1);
const NORTH = Math.atan2(0.457, 0.889);
/** Buildings look along their local +Z. */
const TO_ROAD_FROM_WEST = Math.atan2(-0.889, 0.457);
const TO_ROAD_FROM_EAST = TO_ROAD_FROM_WEST + Math.PI;

/** The old street. Along is south-east, and out is south-west. */
export const onOldFranka = frame(172, 161.1, -0.875, -0.485, -1);
const TO_OLD_FROM_SOUTH = Math.atan2(-0.485, 0.875);

type Frame = typeof onFranka;
const strip = (at: Frame, a0: number, a1: number, o0: number, o1: number) => [...at(a0, o0), ...at(a1, o0), ...at(a1, o1), ...at(a0, o1)];
const line = (at: Frame, ...points: [number, number][]) => points.flatMap(([a, o]) => at(a, o));
/** An uneven patch on the road. */
const blot = (a: number, o: number, long: number, wide: number) =>
  [0, 1, 2, 3, 4, 5, 6].flatMap((i) => {
    const turn = (i / 7) * Math.PI * 2;
    const r = 1 + Math.sin(i * 2.7 + a) * 0.22;
    return onFranka(a + (Math.cos(turn) * long * r) / 2, o + (Math.sin(turn) * wide * r) / 2);
  });

export const FRANKA_RESERVED: number[][] = [
  strip(onFranka, 0, 43, 4.6, 32),
  strip(onFranka, 43, 196, 4.6, 11.5),
  strip(onFranka, 14, 190, -11.5, -4.6),
  // The bend at the bus stop
  strip(onFranka, 196, 290, 4.6, 30),
  strip(onFranka, 200, 276, -34, -4.6),
  strip(onFranka, 34, 54, -26, -4.6),
  strip(onOldFranka, 84, 142, 4, 24),
  strip(onOldFranka, 60, 142, -12, -4),
];

export const FRANKA_PAVING: Paving[] = [
  { surface: 'lawn', outline: strip(onFranka, 4, 41, 10, 30) },
  // From the gate past the flowers to the shed and the house
  { surface: 'border', outline: strip(onFranka, 24.6, 31, 8, 17) },
  { surface: 'border', outline: strip(onFranka, 12, 31, 17, 19.2) },
  { surface: 'concrete', outline: strip(onFranka, 24.6, 31, 3.6, 8) },
  { surface: 'soil', outline: strip(onFranka, 17, 21, 13, 17) },
  { surface: 'soil', outline: strip(onFranka, 21.6, 24, 11, 14.5) },
  // Holes and old repairs in the asphalt
  { surface: 'patch', outline: blot(77, -1.9, 1.5, 0.8) },
  { surface: 'patch', outline: blot(72, -0.6, 4, 2) },
  { surface: 'patch', outline: blot(60, 1.2, 6, 1.7) },
  { surface: 'patch', outline: blot(52, -1.6, 5, 2.2) },
  { surface: 'patch', outline: blot(33, 1.8, 3, 1.4) },
  { surface: 'patch', outline: blot(112, -2, 5, 1.8) },
  { surface: 'patch', outline: blot(140, 1.4, 4, 1.6) },
  // The sandy lay-by at the bus stop
  { surface: 'sand', outline: [949, 1888, 967, 1919, 972, 1917, 956, 1884] },
  { surface: 'sand', outline: strip(onOldFranka, 112, 142, 3, 4.6) },
];

const MAROON = 0x5e2a30;
export const FRANKA_FENCES: CentreFence[] = [
  // The yard: blue outside, grey inside
  { style: 'sheet', color: 0x2453a6, back: 0x9fabab, height: 1.85, points: line(onFranka, [4, 10], [25.8, 10]) },
  { style: 'sheet', color: 0x2f74d0, height: 2, points: line(onFranka, [30.6, 10], [25.8, 10]) },
  { style: 'sheet', color: 0x2453a6, back: 0x9fabab, height: 1.85, points: line(onFranka, [30.6, 10], [41, 10]) },
  { style: 'sheet', color: 0x9fabab, height: 1.8, points: line(onFranka, [41, 20.8], [41, 30], [4, 30], [4, 23]) },
  { style: 'sheet', color: 0x7fb4bd, height: 1.7, points: line(onFranka, [2, 10], [-16, 10]) },
  // Further north on the same side
  { style: 'sheet', color: MAROON, height: 1.75, points: line(onFranka, [44, 10.5], [70, 10.5]) },
  { style: 'pickets', color: 0x7d7466, height: 1.4, points: line(onFranka, [74, 10], [118, 9.6]) },
  { style: 'brick', color: 0xd8cf9a, height: 2.1, points: line(onFranka, [132, 9.6], [139, 9.6]) },
  { style: 'sheet', color: MAROON, height: 1.8, points: line(onFranka, [139, 9.6], [188, 10.6]) },
  // Across the road: green sheets with brick posts
  { style: 'sheet', color: 0x1c5140, height: 1.8, posts: 0xc8743c, points: line(onFranka, [18, -8], [72, -8]) },
  { style: 'brick', color: 0xd9b56a, height: 1.9, points: line(onFranka, [72, -8], [83, -8]) },
  { style: 'sheet', color: MAROON, height: 1.8, points: line(onFranka, [118, -8.4], [186, -7.4]) },
  // The old street: grey boards, then red sheets
  { style: 'boards', color: 0x6d675e, height: 1.55, points: line(onOldFranka, [140, 8], [113, 7.4]) },
  { style: 'sheet', color: 0x8c2f35, height: 1.8, points: line(onOldFranka, [112.5, 7.4], [94, 7.2]) },
  { style: 'sheet', color: 0x4f6f60, height: 1.6, points: line(onOldFranka, [62, -10.5], [140, -10.5]) },
];

const building = (at: Frame, along: number, out: number, rest: Omit<CentreBuilding, 'x' | 'z'>): CentreBuilding => {
  const [x, z] = at(along, out);
  return { x, z, ...rest };
};
export const FRANKA_BUILDINGS: CentreBuilding[] = [
  building(onFranka, 37.8, 16, { style: 'metal-shed', angle: NORTH + Math.PI, width: 8.8, depth: 5.6, height: 2.5 }),
  building(onFranka, 8, 18.2, { style: 'white-brick', angle: TO_ROAD_FROM_WEST, width: 9, depth: 9.4, height: 3 }),
  building(onFranka, 44, -17.5, { style: 'orange-brick', angle: TO_ROAD_FROM_EAST, width: 11, depth: 9, height: 3 }),
  building(onOldFranka, 121, 14.5, { style: 'yellow-brick', angle: TO_OLD_FROM_SOUTH, width: 9, depth: 8.6, height: 3 }),
];

function plant(): CentreTree[] {
  const random = createRandom(21);
  const list: CentreTree[] = [];
  const put = (kind: TreeKind, [x, z]: [number, number], scale: number) => list.push({ kind, x, z, scale: scale * (0.92 + random() * 0.16), turn: random() * Math.PI * 2 });
  const row = (kind: TreeKind, at: Frame, a0: number, a1: number, out: number, every: number, scale: number) => {
    for (let a = a0; a <= a1; a += every * (0.75 + random() * 0.5)) put(kind, at(a, out + (random() - 0.5) * 1.2), scale);
  };
  // In the yard: the apple tree with its white trunk, vines, flowers at the gate, and the tree before the shed
  put('apple', onFranka(20, 11.8), 1.1);
  put('apple', onFranka(33.4, 15.5), 0.75);
  for (const [a, o] of [[18, 13.6], [18, 15.2], [18.2, 16.6], [20, 13.8], [20, 15.4]]) put('bush', onFranka(a, o), 0.5);
  for (const [a, o] of [[22.2, 11.6], [22.8, 12.6], [22.3, 13.6], [23.4, 11.9], [23.4, 13.2], [7, 25.5], [9, 26]]) put('flowers', onFranka(a, o), 1);
  for (const [a, o] of [[36, 27], [24, 27], [14, 27.5]]) put('apple', onFranka(a, o), 0.95);
  // Beside the road, on the way south
  put('poplar', onFranka(43.4, 8.2), 0.85);
  put('poplar', onFranka(47.5, 12.5), 0.72);
  put('maple', onFranka(62, 13.4), 1.4);
  row('bush', onFranka, 46, 70, 9.4, 4.5, 0.75);
  row('maple', onFranka, 76, 128, 13.5, 13, 1);
  row('maple', onFranka, 142, 186, 13, 9, 0.95);
  row('maple', onFranka, 22, 38, -10.6, 7, 0.9);
  row('maple', onFranka, 52, 84, -11, 8, 1.05);
  row('maple', onFranka, 116, 186, -10.8, 6.5, 1);
  row('bush', onFranka, 88, 114, -9, 3.5, 1);
  // Two big trees where the road bends at the bus stop, with thorn in flower and dry reeds
  put('poplar', [976, 1927], 1.2);
  put('oak', [956, 1944], 1.25);
  for (const [x, z] of [[973.5, 1934], [978, 1935], [980, 1921], [983, 1930], [977, 1940]]) put('spirea', [x, z], 1);
  for (const [x, z] of [[952, 1930], [954.5, 1936], [951, 1940], [955, 1950], [952, 1954]]) put('bush', [x, z], 0.9);
  // Thickets on both sides before the bend
  row('bush', onFranka, 236, 262, 9.5, 3.2, 1.1);
  row('bush', onFranka, 238, 268, 13, 4, 1.25);
  row('bush', onFranka, 224, 262, -9.5, 3.2, 1.1);
  row('maple', onFranka, 226, 262, -16, 9, 0.95);
  // The old street: white spirea, and green right up to the road
  put('spirea', onOldFranka(126, -6.8), 1.35);
  put('spirea', onOldFranka(122.5, -7.2), 1.3);
  row('bush', onOldFranka, 64, 118, -7, 3, 1.1);
  row('maple', onOldFranka, 62, 138, -9, 7, 1.05);
  row('maple', onOldFranka, 90, 112, 10, 5, 0.9);
  put('poplar', onOldFranka(88, 11), 0.8);
  return list;
}
export const FRANKA_TREES: CentreTree[] = plant();
