import { ENTRANCES, ROAD_HALF_WIDTH, VILLAGE_START, villageConfig, type RoadKind } from '../config/village';
import { clamp, createRandom } from '../core/math';
import data from './babyntsi.json';
import { CENTRE_BUILDINGS, CENTRE_FENCES, CENTRE_TREES, DAM, HARD_SURFACES, PAVING, POLES_ACROSS, RESERVED, STYLED, TREE_RADIUS, type BuildingStyle } from './centre';

export interface Road {
  kind: RoadKind;
  paved: boolean;
  name?: string;
  half: number;
  /** x, z, x, z and so on. */
  points: number[];
}
interface Segment { road: Road; ax: number; az: number; tx: number; tz: number; length: number }

export interface RoadSpot {
  road: Road;
  /** Nearest point of the centre line, and the direction of the road there. */
  x: number;
  z: number;
  tx: number;
  tz: number;
  /** Metres from the centre line. */
  distance: number;
}

/** f forest, r houses, g field, o summer cottages, c cemetery, i yards, m marsh, . meadow */
export type Land = 'f' | 'r' | 'g' | 'o' | 'c' | 'i' | 'm' | '.';

/** A house with a pitched roof. Its front, local +Z, looks at the street. */
export interface House { x: number; z: number; angle: number; width: number; depth: number; height: number; seed: number }
/** With a `style` it is drawn from photos, in CentreView. */
export interface Block { outline: number[]; height: number; style?: BuildingStyle }
export interface Fence { ax: number; az: number; bx: number; bz: number; seed: number }
export interface Pole { x: number; z: number; angle: number; next: Pole | null }
export interface Tree { x: number; z: number; pine: boolean; scale: number; turn: number; shade: number }
/** Something beside a road, facing it. `angle` points from it to the road. */
export interface Landmark { kind: string; name?: string; x: number; z: number; angle: number }

/** Something a car cannot drive through: an outline, or a circle. */
type Solid = { outline: number[] } | { x: number; z: number; radius: number };

const CELL = 40;
export const TREE_CELL = 40;
const TREE_STEP = 10;
/** Chance of a tree in each 10 m square. */
const TREE_CHANCE: Record<Land, number> = { f: 0.93, r: 0.1, g: 0.004, o: 0.16, c: 0.45, i: 0.04, m: 0.14, '.': 0.05 };
const PINE_SHARE: Record<Land, number> = { f: 0.86, r: 0.12, g: 0, o: 0.1, c: 0.7, i: 0.3, m: 0, '.': 0.35 };

const { half, cell: LAND_CELL } = data;
const SIGNED = new Set(['school', 'townhall', 'post_office']);

/** Places built from photos, where nothing is made up. */
const isReserved = (x: number, z: number): boolean => RESERVED.some((o) => isInside(o, x, z));

class Grid<T> {
  private readonly cells = new Map<number, T[]>();

  private key(cx: number, cz: number): number {
    return cx * 100003 + cz;
  }

  add(item: T, minX: number, maxX: number, minZ: number, maxZ: number): void {
    for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++) {
      for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) {
        const key = this.key(cx, cz);
        const list = this.cells.get(key);
        if (list) list.push(item);
        else this.cells.set(key, [item]);
      }
    }
  }

  at(x: number, z: number): readonly T[] {
    return this.cells.get(this.key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];
  }
}

/** Outlines are found this far outside themselves. */
const REACH = 12;

function bounds(outline: number[]): [number, number, number, number] {
  const xs = outline.filter((_, i) => i % 2 === 0);
  const zs = outline.filter((_, i) => i % 2 === 1);
  return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
}

export function isInside(outline: number[], x: number, z: number): boolean {
  let odd = false;
  for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
    const [ax, az, bx, bz] = [outline[i], outline[i + 1], outline[j], outline[j + 1]];
    if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) odd = !odd;
  }
  return odd;
}

/** Nearest point on the edge of an outline. */
function nearestEdge(outline: number[], x: number, z: number): { x: number; z: number; distance: number } {
  let best = { x, z, distance: Infinity };
  for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
    const [ax, az] = [outline[j], outline[j + 1]];
    const [dx, dz] = [outline[i] - ax, outline[i + 1] - az];
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const [px, pz] = [ax + dx * t, az + dz * t];
    const distance = Math.hypot(x - px, z - pz);
    if (distance < best.distance) best = { x: px, z: pz, distance };
  }
  return best;
}

const areaOf = (o: number[]) => {
  let sum = 0;
  for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) sum += o[j] * o[i + 1] - o[i] * o[j + 1];
  return Math.abs(sum) / 2;
};

/** The corners of a rectangle that is turned like a car with this heading. */
function rectangle(x: number, z: number, angle: number, width: number, depth: number): number[] {
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => {
    const [u, v] = [(a * width) / 2, (b * depth) / 2];
    return [x + u * cos + v * sin, z - u * sin + v * cos];
  });
}

/**
 * The village: real roads, ponds, land and mapped buildings, and made-up houses, fences, poles and trees where the map has none.
 * Contains no rendering code, and is the same on every load.
 */
export class VillageMap {
  readonly half = half;
  readonly roads: Road[];
  readonly water: number[][] = data.water;
  readonly houses: House[] = [];
  readonly blocks: Block[] = [];
  readonly fences: Fence[] = [];
  readonly poles: Pole[] = [];
  readonly landmarks: Landmark[] = [];
  private readonly land: string[];
  private readonly segments: Segment[] = [];
  private readonly segmentGrid = new Grid<Segment>();
  private readonly solids = new Grid<Solid>();
  private readonly waterGrid = new Grid<number[]>();
  private readonly trees = new Map<string, Tree[]>();

  constructor() {
    this.land = data.land.map((row) => row.replace(/(\d+)(\D)/g, (_, count: string, letter: string) => letter.repeat(Number(count))));
    this.roads = data.roads.map((r) => ({ ...r, kind: r.kind as RoadKind, half: ROAD_HALF_WIDTH[r.kind as RoadKind] }));
    for (const road of this.roads) {
      const { points: p } = road;
      for (let i = 2; i < p.length; i += 2) {
        const [ax, az, bx, bz] = [p[i - 2], p[i - 1], p[i], p[i + 1]];
        const length = Math.hypot(bx - ax, bz - az);
        if (length < 0.01) continue;
        const segment = { road, ax, az, tx: (bx - ax) / length, tz: (bz - az) / length, length };
        this.segments.push(segment);
        this.segmentGrid.add(segment, Math.min(ax, bx) - REACH, Math.max(ax, bx) + REACH, Math.min(az, bz) - REACH, Math.max(az, bz) + REACH);
      }
    }
    for (const outline of this.water) {
      const [a, b, c, d] = bounds(outline);
      this.waterGrid.add(outline, a - REACH, b + REACH, c - REACH, d + REACH);
    }
    this.addMappedBuildings();
    this.addLandmarks();
    this.addPlots();
    this.addCentre();
    this.addPoles();
  }

  landAt(x: number, z: number): Land {
    // Past the edge, the land goes on as it was
    const c = clamp(Math.floor((x + half.x) / LAND_CELL), 0, this.land[0].length - 1);
    const r = clamp(Math.floor((z + half.z) / LAND_CELL), 0, this.land.length - 1);
    return this.land[r][c] as Land;
  }

  /** The road that covers this point the most, if one is within a few metres. Asphalt comes before dirt. */
  roadAt(x: number, z: number): RoadSpot | null {
    let best: RoadSpot | null = null;
    let score = Infinity;
    for (const s of this.segmentGrid.at(x, z)) {
      const spot = onSegment(s, x, z);
      const off = spot.distance - s.road.half;
      if (off > REACH - s.road.half) continue;
      const rank = off > 0 ? off + 100 : off + (s.road.paved ? 0 : 50);
      if (rank < score) [best, score] = [spot, rank];
    }
    return best;
  }

  /** The nearest road wide enough for a car to be put on. */
  nearestRoad(x: number, z: number, kinds: readonly RoadKind[] = ['main', 'street', 'lane']): RoadSpot {
    let best: RoadSpot | null = null;
    for (const s of this.segments) {
      if (!kinds.includes(s.road.kind)) continue;
      const spot = onSegment(s, x, z);
      const inside = Math.abs(spot.x) < half.x - 40 && Math.abs(spot.z) < half.z - 40;
      if (inside && (!best || spot.distance < best.distance)) best = spot;
    }
    return best!;
  }

  /** Where free ride starts: on the right-hand side of the road. */
  get start(): { x: number; z: number; heading: number } {
    const { x, z, tx, tz } = this.nearestRoad(VILLAGE_START.x, VILLAGE_START.z, ['main']);
    // Towards the centre, which is south
    const s = tz > 0 ? -1 : 1;
    return { x: x - tz * s * 1.9, z: z + tx * s * 1.9, heading: Math.atan2(tx * s, tz * s) };
  }

  /** Pavements and yards that are as firm as a road. */
  isPaved(x: number, z: number): boolean {
    return PAVING.some((p) => HARD_SURFACES.has(p.surface) && isInside(p.outline, x, z));
  }

  inWater(x: number, z: number): boolean {
    return this.waterGrid.at(x, z).some((outline) => isInside(outline, x, z));
  }

  /** How far a circle is inside something solid, and the way out. */
  touch(x: number, z: number, radius: number): { depth: number; nx: number; nz: number } | null {
    let best: { depth: number; nx: number; nz: number } | null = null;
    const keep = (depth: number, nx: number, nz: number) => {
      if (depth > 0 && (!best || depth > best.depth)) best = { depth, nx, nz };
    };
    for (const s of this.solids.at(x, z)) {
      if ('radius' in s) this.touchCircle(s, x, z, radius, keep);
      else {
        const edge = nearestEdge(s.outline, x, z);
        const inside = isInside(s.outline, x, z);
        if (!inside && edge.distance > radius) continue;
        const away = (inside ? -1 : 1) / Math.max(edge.distance, 1e-6);
        keep(inside ? edge.distance + radius : radius - edge.distance, (x - edge.x) * away, (z - edge.z) * away);
      }
    }
    for (const dx of [-3, 3]) {
      for (const dz of [-3, 3]) {
        const [cx, cz] = [Math.floor((x + dx) / TREE_CELL), Math.floor((z + dz) / TREE_CELL)];
        // Only look at each square once
        if ((dx > 0 && cx === Math.floor((x - 3) / TREE_CELL)) || (dz > 0 && cz === Math.floor((z - 3) / TREE_CELL))) continue;
        for (const t of this.treesIn(cx, cz)) this.touchCircle({ x: t.x, z: t.z, radius: 0.3 * t.scale }, x, z, radius, keep);
      }
    }
    return best;
  }

  private touchCircle(c: { x: number; z: number; radius: number }, x: number, z: number, radius: number, keep: (depth: number, nx: number, nz: number) => void): void {
    const [dx, dz] = [x - c.x, z - c.z];
    const reach = c.radius + radius;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) return;
    const distance = Math.hypot(dx, dz) || 1e-6;
    keep(reach - distance, dx / distance, dz / distance);
  }

  /** The trees of one 40 m square, worked out when they are first needed. */
  treesIn(cx: number, cz: number): readonly Tree[] {
    const key = `${cx},${cz}`;
    const known = this.trees.get(key);
    if (known) return known;
    const random = createRandom(Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663));
    const list: Tree[] = [];
    for (let u = 0; u < TREE_CELL; u += TREE_STEP) {
      for (let v = 0; v < TREE_CELL; v += TREE_STEP) {
        const x = cx * TREE_CELL + u + 1 + random() * (TREE_STEP - 2);
        const z = cz * TREE_CELL + v + 1 + random() * (TREE_STEP - 2);
        const [chance, kind, scale, turn, shade] = [random(), random(), 0.75 + random() * 0.55, random() * Math.PI * 2, 0.8 + random() * 0.35];
        const land = this.landAt(x, z);
        if (chance > TREE_CHANCE[land] || isReserved(x, z) || !this.isClear(x, z, 3, 2.2)) continue;
        list.push({ x, z, pine: kind < PINE_SHARE[land], scale, turn, shade });
      }
    }
    this.trees.set(key, list);
    return list;
  }

  /** True if nothing solid, no pond and no road is this close. */
  private isClear(x: number, z: number, room: number, fromRoad: number): boolean {
    for (const s of this.segmentGrid.at(x, z)) if (onSegment(s, x, z).distance < s.road.half + fromRoad) return false;
    for (const s of this.solids.at(x, z)) {
      if ('radius' in s ? Math.hypot(s.x - x, s.z - z) < s.radius + room : isInside(s.outline, x, z) || nearestEdge(s.outline, x, z).distance < room) return false;
    }
    return !this.waterGrid.at(x, z).some((o) => isInside(o, x, z) || nearestEdge(o, x, z).distance < room);
  }

  private addSolid(solid: Solid): void {
    const [a, b, c, d] = 'radius' in solid ? [solid.x, solid.x, solid.z, solid.z] : bounds(solid.outline);
    this.solids.add(solid, a - REACH, b + REACH, c - REACH, d + REACH);
  }

  private addMappedBuildings(): void {
    data.buildings.forEach((outline, i) => {
      this.addSolid({ outline });
      const area = areaOf(outline);
      if (area > 230 || outline.length > 12) {
        const style = STYLED.find((s) => isInside(outline, s.x, s.z))?.style;
        this.blocks.push({ outline, height: area > 380 ? 6.8 : 3.8, ...(style && { style }) });
        return;
      }
      // Seen along its longest wall
      let [tx, tz, longest] = [1, 0, 0];
      for (let k = 0, j = outline.length - 2; k < outline.length; j = k, k += 2) {
        const [dx, dz] = [outline[k] - outline[j], outline[k + 1] - outline[j + 1]];
        const length = Math.hypot(dx, dz);
        if (length > longest) [tx, tz, longest] = [dx / length, dz / length, length];
      }
      const along = outline.flatMap((_, k) => (k % 2 ? [] : [outline[k] * tx + outline[k + 1] * tz]));
      const across = outline.flatMap((_, k) => (k % 2 ? [] : [outline[k] * -tz + outline[k + 1] * tx]));
      const [a0, a1, b0, b1] = [Math.min(...along), Math.max(...along), Math.min(...across), Math.max(...across)];
      const [a, b] = [(a0 + a1) / 2, (b0 + b1) / 2];
      this.houses.push({
        x: a * tx - b * tz, z: a * tz + b * tx, angle: Math.atan2(-tz, tx), width: a1 - a0, depth: b1 - b0, height: 3 + (area > 120 ? 0.6 : 0), seed: 5000 + i,
      });
    });
  }

  private addLandmarks(): void {
    /** Beside the road nearest to a place, on the same side of it. */
    const beside = (x: number, z: number, gap: number, kinds?: RoadKind[]) => {
      const spot = this.nearestRoad(x, z, kinds);
      const side = Math.sign((x - spot.x) * -spot.tz + (z - spot.z) * spot.tx) || 1;
      const off = side * (spot.road.half + gap);
      return { x: spot.x - spot.tz * off, z: spot.z + spot.tx * off, angle: Math.atan2(spot.tz * side, -spot.tx * side) };
    };
    for (const { kind, at, name } of data.places as { kind: string; at: number[]; name?: string }[]) {
      const [x, z] = at;
      // These have their names on the building
      if (SIGNED.has(kind) && isReserved(x, z)) continue;
      if (kind === 'water_tower' || kind === 'mast') {
        this.landmarks.push({ kind, x, z, angle: 0 });
        this.addSolid({ x, z, radius: kind === 'mast' ? 1.6 : 1.3 });
      } else if (kind === 'place_of_worship') {
        const { angle } = beside(x, z, 0);
        this.landmarks.push({ kind, x, z, angle });
        this.addSolid({ outline: rectangle(x, z, angle, 9, 17) });
      } else if (kind === 'bus_stop') {
        const spot = beside(x, z, 3);
        this.landmarks.push({ kind, name, ...spot });
        // The back wall. Cars can stop under the roof.
        this.addSolid({ outline: rectangle(spot.x - Math.sin(spot.angle) * 0.9, spot.z - Math.cos(spot.angle) * 0.9, spot.angle, 4.4, 0.3) });
      } else {
        const spot = beside(x, z, 1.7);
        this.landmarks.push({ kind, ...spot });
        this.addSolid({ x: spot.x, z: spot.z, radius: 0.25 });
      }
    }
    for (const { x, z } of ENTRANCES) {
      const spot = this.nearestRoad(x, z, ['main']);
      // Read by those who drive in, on their right
      const s = spot.x * spot.tx + spot.z * spot.tz > 0 ? -1 : 1;
      const [tx, tz, off] = [spot.tx * s, spot.tz * s, spot.road.half + 2];
      const at = { x: spot.x - tz * off, z: spot.z + tx * off };
      this.landmarks.push({ kind: 'entrance', ...at, angle: Math.atan2(-tx, -tz) });
      this.addSolid({ ...at, radius: 0.3 });
    }
  }

  /** Houses with fences along the streets, where the map has none. */
  private addPlots(): void {
    const { width: room, setback, fenceGap, gate } = villageConfig.plot;
    for (const road of this.roads) {
      const { points: p, half: roadHalf } = road;
      if (road.kind === 'track' || (road.kind === 'main' && !road.name)) continue;
      for (const side of [-1, 1]) {
        let next = 9;
        let walked = 0;
        for (let i = 2; i < p.length; i += 2) {
          const [ax, az] = [p[i - 2], p[i - 1]];
          const length = Math.hypot(p[i] - ax, p[i + 1] - az);
          if (length < 0.01) continue;
          const [tx, tz] = [(p[i] - ax) / length, (p[i + 1] - az) / length];
          for (; next < walked + length; next += 6) {
            const d = next - walked;
            /** `out` metres from the road's middle. */
            const at = (along: number, out: number): [number, number] => [ax + tx * (d + along) - tz * out * side, az + tz * (d + along) + tx * out * side];
            // Each plot has its own chances, so that a change in one street leaves the others as they were
            const [px, pz] = at(side, 0);
            const own = Math.imul(Math.round(px), 73856093) ^ Math.imul(Math.round(pz), 19349663);
            const random = createRandom(own);
            const small = this.landAt(...at(0, roadHalf + 14)) === 'o';
            const wide = small ? 17 : room;
            const w = small ? 5 + random() * 1.5 : 8 + random() * 4;
            const deep = small ? 4.5 + random() : 7 + random() * 2.5;
            const front = roadHalf + fenceGap;
            const [x, z] = at(0, front + (small ? 3 : setback) + deep / 2);
            const land = this.landAt(x, z);
            const lived = land === 'r' || land === 'o' || (land === '.' && road.kind === 'street');
            const free = [-1, 0, 1].every((u) => [-1, 0, 1].every((v) => {
              const [cx, cz] = at((u * w) / 2, front + (small ? 3 : setback) + deep / 2 + (v * deep) / 2);
              return this.isClear(cx, cz, 4.5, 4);
            }));
            const inside = Math.abs(x) < half.x - 30 && Math.abs(z) < half.z - 30;
            if (!lived || !free || !inside || random() < 0.07) continue;
            if ([-1, 0, 1].some((u) => [-1, 0, 1].some((v) => {
              const [cx, cz] = at((u * w) / 2, front + (small ? 3 : setback) + deep / 2 + (v * deep) / 2);
              return isReserved(cx, cz);
            }))) {
              next += wide - 6;
              continue;
            }
            // Local +Z looks at the road
            const angle = Math.atan2(tz * side, -tx * side);
            const house = { x, z, angle, width: w, depth: deep, height: small ? 2.5 : 2.9 + random() * 0.6, seed: (own >>> 0) % 5000 };
            this.houses.push(house);
            this.addSolid({ outline: rectangle(x, z, angle, w, deep) });
            const edge = wide / 2 - 0.4;
            this.addFence(at(-edge, front), at(-gate / 2 - 2, front), house.seed);
            this.addFence(at(gate / 2 - 2, front), at(edge, front), house.seed);
            this.addFence(at(edge, front), at(edge, front + (small ? 12 : 20)), house.seed);
            next += wide - 6;
          }
          walked += length;
        }
      }
    }
  }

  private addFence([ax, az]: [number, number], [bx, bz]: [number, number], seed: number): void {
    const length = Math.hypot(bx - ax, bz - az);
    const steps = Math.ceil(length / 1.5);
    // Leaves side streets, ponds and other plots open
    for (let i = 0; i <= steps; i++) {
      const [x, z] = [ax + ((bx - ax) * i) / steps, az + ((bz - az) * i) / steps];
      for (const s of this.segmentGrid.at(x, z)) if (onSegment(s, x, z).distance < s.road.half + 1.6) return;
      if (this.waterGrid.at(x, z).some((o) => isInside(o, x, z))) return;
      if (isReserved(x, z)) return;
      if (i > 0 && i < steps && this.solids.at(x, z).some((s) => ('radius' in s ? Math.hypot(s.x - x, s.z - z) < s.radius + 1 : isInside(s.outline, x, z)))) return;
    }
    this.fences.push({ ax, az, bx, bz, seed });
    this.addSolid({ outline: rectangle((ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), 0.16, length) });
  }

  /** The middle of the village and the factory, placed by hand from photos. */
  private addCentre(): void {
    for (const { x, z, angle, width, depth, style, height } of CENTRE_BUILDINGS) {
      const outline = rectangle(x, z, angle, width, depth);
      this.blocks.push({ outline, height, style });
      this.addSolid({ outline });
    }
    for (const { points: p } of CENTRE_FENCES) {
      for (let i = 2; i < p.length; i += 2) {
        const [ax, az, bx, bz] = [p[i - 2], p[i - 1], p[i], p[i + 1]];
        this.addSolid({ outline: rectangle((ax + bx) / 2, (az + bz) / 2, Math.atan2(bx - ax, bz - az), 0.16, Math.hypot(bx - ax, bz - az)) });
      }
    }
    for (let i = 1; i < DAM.length; i++) {
      const [a, b] = [DAM[i - 1], DAM[i]];
      this.addSolid({ outline: [a[0], a[1], b[0], b[1], b[4], b[5], a[4], a[5]] });
    }
    for (const { x, z, kind, scale } of CENTRE_TREES) {
      const radius = TREE_RADIUS[kind];
      if (radius) this.addSolid({ x, z, radius: radius * scale });
    }
  }

  /** Power poles along the streets, joined by wires. */
  private addPoles(): void {
    for (const road of this.roads) {
      if (road.kind === 'track' || road.kind === 'lane') continue;
      const { points: p } = road;
      let next = 14;
      let walked = 0;
      let last: Pole | null = null;
      for (let i = 2; i < p.length; i += 2) {
        const length = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
        if (length < 0.01) continue;
        const [tx, tz] = [(p[i] - p[i - 2]) / length, (p[i + 1] - p[i - 1]) / length];
        for (; next < walked + length; next += villageConfig.poleEvery) {
          const d = next - walked;
          const off = (road.half + 1.5) * (road.kind === 'main' && POLES_ACROSS.has(road.name ?? '') ? -1 : 1);
          const [x, z] = [p[i - 2] + tx * d - tz * off, p[i - 1] + tz * d + tx * off];
          const blocked = this.segmentGrid.at(x, z).some((s) => onSegment(s, x, z).distance < s.road.half + 1) || this.touch(x, z, 0.6) !== null || this.inWater(x, z);
          if (blocked) {
            last = null;
            continue;
          }
          const pole: Pole = { x, z, angle: Math.atan2(tz * Math.sign(off), -tx * Math.sign(off)), next: null };
          if (last) last.next = pole;
          last = pole;
          this.poles.push(pole);
          this.addSolid({ x, z, radius: 0.18 });
        }
        walked += length;
      }
    }
    // Trees looked at while placing poles may stand too close to them
    this.trees.clear();
  }
}

function onSegment(s: Segment, x: number, z: number): RoadSpot {
  const t = clamp((x - s.ax) * s.tx + (z - s.az) * s.tz, 0, s.length);
  const [px, pz] = [s.ax + s.tx * t, s.az + s.tz * t];
  return { road: s.road, x: px, z: pz, tx: s.tx, tz: s.tz, distance: Math.hypot(x - px, z - pz) };
}

let village: VillageMap | null = null;
/** Worked out once, when it is first needed. */
export const villageMap = (): VillageMap => (village ??= new VillageMap());
