import type { CentreBuilding, CentreFence, CentreTree, Paving, TreeKind } from './centre';
import { createRandom } from '../core/math';

/**
 * Ivana Franka Street, placed by hand from photos and a view from above: a yard with a blue fence, the street around it, the bend at the bus stop,
 * and a piece of the old street nearer the middle of the village.
 */

/** A straight piece of street: a place `along` it, and `out` metres from its middle. */
const frame = (x: number, z: number, dx: number, dz: number, side: 1 | -1) =>
  (along: number, out: number): [number, number] => [x + dx * along + dz * side * out, z + dz * along - dx * side * out];

/** The main road. Along is north, and out is west, where the yard is. */
export const onFranka = frame(845.9, 1703.3, 0.457, 0.889, 1);
const NORTH = Math.atan2(0.457, 0.889);
/** Buildings look along their local +Z. */
const TO_ROAD_FROM_EAST = Math.atan2(0.889, -0.457);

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
  strip(onFranka, -5, 50, 4.6, 60),
  strip(onFranka, -32, -5, 4.6, 11.5),
  strip(onFranka, 50, 196, 4.6, 11.5),
  strip(onFranka, 14, 190, -11.5, -4.6),
  strip(onFranka, -3, 36, -34, -4.6),
  // The bend at the bus stop
  strip(onFranka, 196, 290, 4.6, 30),
  strip(onFranka, 200, 276, -34, -4.6),
  strip(onFranka, 46, 71, -30, -4.6),
  strip(onOldFranka, 84, 142, 4, 24),
  strip(onOldFranka, 60, 142, -12, -4),
];

export const FRANKA_PAVING: Paving[] = [
  // The yard lies askew to the road: its shape, and those of the drive and the buildings, are as seen from above
  { surface: 'lawn', outline: line(onFranka, [38, 9.6], [15.2, 10], [6.5, 30.9], [0.8, 41.4], [6, 50.1], [21.1, 56.5], [39.9, 22.4], [41, 12.4]) },
  { surface: 'border', outline: line(onFranka, [37.9, 9.4], [33.2, 9.8], [29, 22.8], [32.9, 24.6]) },
  { surface: 'border', outline: line(onFranka, [29, 22.8], [32.9, 24.6], [29.3, 34.8], [26.6, 33.6]) },
  { surface: 'concrete', outline: line(onFranka, [37.9, 9.4], [33.2, 9.8], [32, 3.6], [37.4, 3.6]) },
  { surface: 'soil', outline: line(onFranka, [30.2, 15], [28, 14.4], [25.8, 21], [28, 22]) },
  { surface: 'soil', outline: line(onFranka, [32.2, 10.8], [30.4, 10.8], [29.4, 14], [31.2, 14.4]) },
  // The kitchen garden to the south, and the track across the road
  { surface: 'soil', outline: line(onFranka, [12, 12], [2, 12], [-4, 40], [0, 41]) },
  { surface: 'sand', outline: line(onFranka, [1.9, -3.5], [2.4, -14.6], [8, -32], [5.2, -32], [-0.6, -13.6], [-1.2, -3.5]) },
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
  // The yard: blue along the road and grey inside, and grey all around
  { style: 'sheet', color: 0x2453a6, back: 0x9fabab, height: 1.85, points: line(onFranka, [15.2, 10], [33.4, 9.9]) },
  // The gate stands open, so that cars can drive in
  { style: 'sheet', color: 0x2f74d0, height: 2, points: line(onFranka, [37.8, 9.6], [38.5, 11.7]) },
  { style: 'sheet', color: 0x2f74d0, height: 2, points: line(onFranka, [33.4, 9.9], [32.4, 11.9]) },
  { style: 'sheet', color: 0x2453a6, back: 0x9fabab, height: 1.85, points: line(onFranka, [37.8, 9.6], [41, 12.3]) },
  { style: 'sheet', color: 0xa9b8ba, height: 1.8, points: line(onFranka, [15.2, 10], [13.4, 15.4], [6.5, 30.9]) },
  { style: 'sheet', color: 0x9fabab, height: 1.8, points: line(onFranka, [39.9, 22.6], [21.1, 56.5], [18.5, 55.6]) },
  { style: 'sheet', color: 0x7fb4bd, height: 1.7, points: line(onFranka, [-1, 10], [-31, 9.6]) },
  // Further north on the same side
  { style: 'sheet', color: MAROON, height: 1.75, points: line(onFranka, [46, 10.4], [76, 10.4]) },
  { style: 'pickets', color: 0x7d7466, height: 1.4, points: line(onFranka, [80, 10], [118, 9.6]) },
  { style: 'brick', color: 0xd8cf9a, height: 2.1, points: line(onFranka, [132, 9.6], [139, 9.6]) },
  { style: 'sheet', color: MAROON, height: 1.8, points: line(onFranka, [139, 9.6], [188, 10.6]) },
  // Across the road: green sheets with brick posts
  { style: 'sheet', color: 0x1c5140, height: 1.8, posts: 0xc8743c, points: line(onFranka, [37, -8], [72, -8]) },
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
  building(onFranka, 42.1, 17.3, { style: 'metal-shed', angle: NORTH - 3.02, width: 8.8, depth: 5.6, height: 2.5 }),
  building(onFranka, 20.6, 28.6, { style: 'white-brick', angle: NORTH - 1.196, width: 10.5, depth: 11.5, height: 3 }),
  building(onFranka, 12.4, 47.9, { style: 'outbuilding', angle: NORTH - 1.15, width: 11, depth: 7, height: 2.6 }),
  building(onFranka, 5.4, 36.8, { style: 'outbuilding', angle: NORTH - 2.666, width: 11, depth: 4, height: 2.2 }),
  building(onFranka, 59, -20.5, { style: 'orange-brick', angle: TO_ROAD_FROM_EAST, width: 11, depth: 9, height: 3 }),
  building(onOldFranka, 121, 14.5, { style: 'yellow-brick', angle: TO_OLD_FROM_SOUTH, width: 9, depth: 8.6, height: 3 }),
];

function plant(): CentreTree[] {
  const random = createRandom(21);
  const list: CentreTree[] = [];
  const put = (kind: TreeKind, [x, z]: [number, number], scale: number) => list.push({ kind, x, z, scale: scale * (0.92 + random() * 0.16), turn: random() * Math.PI * 2 });
  const row = (kind: TreeKind, at: Frame, a0: number, a1: number, out: number, every: number, scale: number) => {
    for (let a = a0; a <= a1; a += every * (0.75 + random() * 0.5)) put(kind, at(a, out + (random() - 0.5) * 1.2), scale);
  };
  // In the yard: the apple tree with its white trunk, vines along the drive, and flowers at the gate
  put('apple', onFranka(26.5, 12.8), 1.1);
  put('apple', onFranka(37.2, 17.4), 0.7);
  for (const [a, o] of [[29, 16], [28.4, 17.6], [27.8, 19.2], [27.2, 20.8]]) put('bush', onFranka(a, o), 0.5);
  for (const [a, o] of [[31.6, 11.4], [31.2, 12.4], [30.8, 13.4], [30.4, 11.6], [30, 12.8], [18, 20], [17, 21.5]]) put('flowers', onFranka(a, o), 1);
  for (const [a, o] of [[14, 22], [24, 41], [20, 40]]) put('apple', onFranka(a, o), 0.9);
  // The big tree between the fence and the road, and two north of the gate
  put('maple', onFranka(20.4, 8), 1.35);
  put('poplar', onFranka(46.5, 8), 0.8);
  put('poplar', onFranka(50.5, 13.4), 0.72);
  put('maple', onFranka(62, 13.4), 1.4);
  row('bush', onFranka, 52, 74, 9.2, 4.5, 0.75);
  row('maple', onFranka, 76, 128, 13.5, 13, 1);
  row('maple', onFranka, 142, 186, 13, 9, 0.95);
  row('bush', onFranka, 6, 34, -10, 4, 1);
  row('maple', onFranka, 12, 34, -18, 8, 0.8);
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
