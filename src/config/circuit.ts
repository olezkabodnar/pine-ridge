export type TrackPoint = [x: number, z: number, height: number];
/** A corner of the layout: where the straights would meet, how wide the bend is, and its height. */
export type Corner = [x: number, z: number, radius: number, height: number];

const STRAIGHT_STEP = 25;

/**
 * Turns corners into centre-line points: straights joined by round bends.
 * The start line is half-way between the last corner and the first.
 */
export function circuit(corners: Corner[]): TrackPoint[] {
  const n = corners.length;
  const bends = corners.map(([x, z, radius], i) => {
    const [px, pz] = corners[(i + n - 1) % n];
    const [nx, nz] = corners[(i + 1) % n];
    const inLength = Math.hypot(x - px, z - pz);
    const outLength = Math.hypot(nx - x, nz - z);
    const [ax, az] = [(x - px) / inLength, (z - pz) / inLength];
    const [bx, bz] = [(nx - x) / outLength, (nz - z) / outLength];
    const turn = Math.atan2(ax * bz - az * bx, ax * bx + az * bz);
    const cut = radius * Math.tan(Math.abs(turn) / 2);
    const steps = 2 * Math.max(1, Math.ceil((Math.abs(turn) * radius) / 20));
    const points: [number, number][] = [];
    for (let k = 0; k <= steps; k++) {
      const angle = (turn * k) / steps;
      const along = Math.sin(Math.abs(angle)) * radius - cut;
      const across = (1 - Math.cos(angle)) * radius * Math.sign(turn);
      points.push([x + ax * along - az * across, z + az * along + ax * across]);
    }
    return { points, cut, outLength };
  });

  const flat: [number, number][] = [];
  /** Where the height is known: at the start line and in the middle of each bend. */
  const keys: { index: number; height: number }[] = [];
  const straight = (from: [number, number], to: [number, number]) => {
    const count = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / STRAIGHT_STEP));
    for (let k = 1; k < count; k++) flat.push([from[0] + ((to[0] - from[0]) * k) / count, from[1] + ((to[1] - from[1]) * k) / count]);
  };
  const first = bends[0].points[0];
  const last = bends[n - 1].points.at(-1)!;
  const start: [number, number] = [(first[0] + last[0]) / 2, (first[1] + last[1]) / 2];
  const startHeight = (corners[0][3] + corners[n - 1][3]) / 2;

  flat.push(start);
  keys.push({ index: 0, height: startHeight });
  straight(start, first);
  bends.forEach((bend, i) => {
    const next = bends[(i + 1) % n];
    if (bend.cut + next.cut > bend.outLength) throw new Error(`Corners ${i} and ${(i + 1) % n} are too close together`);
    keys.push({ index: flat.length + (bend.points.length - 1) / 2, height: corners[i][3] });
    flat.push(...bend.points);
    straight(bend.points.at(-1)!, i === n - 1 ? start : next.points[0]);
  });
  keys.push({ index: flat.length, height: startHeight });

  // Spread each climb over the whole road between two known heights
  const distance = [0];
  for (let i = 0; i < flat.length; i++) {
    const [a, b] = [flat[i], flat[(i + 1) % flat.length]];
    distance.push(distance[i] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  return flat.map(([x, z], i) => {
    const k = keys.findIndex((key) => key.index > i);
    const [from, to] = [keys[k - 1], keys[k]];
    const t = (distance[i] - distance[from.index]) / (distance[to.index] - distance[from.index]);
    const ease = (t + t * t * (3 - 2 * t)) / 2;
    return [x, z, from.height + (to.height - from.height) * ease];
  });
}
