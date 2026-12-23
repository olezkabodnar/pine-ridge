import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
} from 'three';
import { MeshBuilder } from '../core/geometry';
import { createRandom } from '../core/math';
import { createStuntRoad } from './stuntRoad';
import { THEMES } from './themes';
import type { TrackPath, TrackSample } from './TrackPath';

/** Grass verge continues this far past the barrier, then drops below the terrain. */
export const VERGE_MARGIN = 5;
const CURB_CURVATURE = 1 / 110;

/** A value along the track, or the same everywhere. */
type Along = number | ((index: number) => number);
type Edge = { offset: Along; y: Along };

const valueAt = (v: Along, index: number) => (typeof v === 'number' ? v : v(index));
const point = (s: TrackSample, i: number, e: Edge) => {
  const offset = valueAt(e.offset, i);
  return [s.x + s.rx * offset, s.y + valueAt(e.y, i), s.z + s.rz * offset];
};

/** No normal road here: a jump, or the loop, which has a mesh of its own. */
const isMissing = (path: TrackPath, index: number) => {
  const middle = (index + 0.5) * path.spacing;
  return path.gapAt(middle) !== null || path.inLoop(middle);
};

/** Builds a strip that follows the track between two edges. `color` may return null to leave a gap. */
function strip(path: TrackPath, left: Edge, right: Edge, color: (index: number) => Color | null): BufferGeometry {
  const mesh = new MeshBuilder();
  path.samples.forEach((s, i) => {
    const c = color(i);
    if (!c || isMissing(path, i)) return;
    const next = path.at(i + 1);
    mesh.quad(point(s, i, left), point(s, i, right), point(next, i + 1, right), point(next, i + 1, left), c);
  });
  return mesh.build();
}

export function createTrackMesh(path: TrackPath): Group {
  const group = new Group();
  const { roadHalfWidth: half, barrierOffset, pit } = path.config;
  const between = (i: number, from: number, to: number) => {
    const d = path.fromStart(i * path.spacing);
    return d >= from && d < to;
  };
  const inLane = (i: number) => between(i, pit.laneFrom, pit.laneTo);
  const inBox = (i: number) => between(i, pit.boxFrom, pit.boxTo);
  const { road } = THEMES[path.config.theme];
  const random = createRandom(7);

  const add = (geometry: BufferGeometry, layer = 0, doubleSided = false, roughness = 0.95) => {
    const material = new MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness, side: doubleSided ? DoubleSide : 0,
      // Higher layers are drawn on top of the surface below them.
      polygonOffset: layer > 0, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer * 4,
    });
    const mesh = new Mesh(geometry, material);
    // Thin rails would show speckled shadows on themselves, so they only cast them.
    mesh.receiveShadow = !doubleSided;
    mesh.castShadow = doubleSided;
    group.add(mesh);
  };

  // Asphalt: four lanes of slightly different patches
  for (let lane = 0; lane < 4; lane++) {
    const a = -half + (lane * half) / 2;
    const shades = path.samples.map(() => new Color(road.asphalt).multiplyScalar(0.94 + random() * 0.12));
    add(strip(path, { offset: a, y: 0 }, { offset: a + half / 2, y: 0 }, (i) => shades[Math.floor(i / 3) * 3]));
  }

  // Grass verges with mown stripes
  const grass = road.verge.map((c) => new Color(c));
  const outer = barrierOffset + VERGE_MARGIN;
  const plastic = new Color(road.edge ?? 0);
  /** Ramps are plastic all the way across. */
  const raised = (i: number) => path.at(i).y - path.at(i).base;
  const stripe = (i: number) => (Math.max(raised(i), raised(i + 1)) > 0.05 ? plastic : grass[Math.floor(i / 5) % 2]);
  // Reaches down to the ground beside ramps
  const skirt = (i: number) => -4 - raised(i) * 2.4;
  add(strip(path, { offset: -outer, y: 0 }, { offset: -half, y: 0 }, stripe));
  add(strip(path, { offset: half, y: 0 }, { offset: barrierOffset, y: 0 }, (i) => (inLane(i) ? null : stripe(i))));
  add(strip(path, { offset: barrierOffset, y: 0 }, { offset: outer, y: 0 }, stripe));
  add(strip(path, { offset: -outer - 5, y: skirt }, { offset: -outer, y: 0 }, stripe));
  add(strip(path, { offset: outer, y: 0 }, { offset: outer + 5, y: skirt }, stripe));

  // Pit lane, with a painted box where cars are repaired
  const laneShades = road.lane.map((c) => new Color(c));
  const boxPaint = [new Color(0x2f7f9f), new Color(0x2b7592)];
  const boxEdge = new Color(0xf6efe0);
  add(strip(path, { offset: half, y: 0 }, { offset: barrierOffset, y: 0 }, (i) => (inLane(i) ? laneShades[Math.floor(i / 3) % 2] : null)));
  add(strip(path, { offset: half + 0.5, y: 0.01 }, { offset: barrierOffset - 0.5, y: 0.01 }, (i) => (inBox(i) ? boxPaint[i % 2] : null)), 1);
  for (const offset of [half + 0.5, barrierOffset - 0.7]) {
    add(strip(path, { offset, y: 0.015 }, { offset: offset + 0.2, y: 0.015 }, (i) => (inBox(i) ? boxEdge : null)), 2);
  }

  // Raised edges of a toy track. They leave room for the pit lane.
  if (road.edge !== undefined) {
    const edge = (i: number) => (between(i, pit.laneFrom, pit.laneTo) ? null : plastic);
    add(strip(path, { offset: -half - 0.5, y: 0.03 }, { offset: -half + 0.3, y: 0.1 }, () => plastic), 1);
    add(strip(path, { offset: half - 0.3, y: 0.1 }, { offset: half + 0.5, y: 0.03 }, edge), 1);
  }

  // Painted lines
  const white = new Color(road.line);
  add(strip(path, { offset: -half + 0.35, y: 0.01 }, { offset: -half + 0.55, y: 0.01 }, () => white), 1);
  add(strip(path, { offset: half - 0.55, y: 0.01 }, { offset: half - 0.35, y: 0.01 }, () => white), 1);
  add(strip(path, { offset: -0.09, y: 0.01 }, { offset: 0.09, y: 0.01 }, (i) => (i % 6 < 2 ? white : null)), 1);

  // Curbs, extended a little before and after each corner
  const curbColors = road.curb.map((c) => new Color(c));
  const curbed = path.samples.map((_, i) => {
    for (let k = -6; k <= 6; k++) if (Math.abs(path.at(i + k).curvature) > CURB_CURVATURE) return true;
    return false;
  });
  const curbColor = (i: number) => (curbed[i] ? curbColors[i % 2] : null);
  add(strip(path, { offset: -half - 0.9, y: 0.02 }, { offset: -half + 0.15, y: 0.07 }, curbColor), 2);
  add(strip(path, { offset: half - 0.15, y: 0.07 }, { offset: half + 0.9, y: 0.02 }, curbColor), 2);

  // Guard rails: two beams on each side, with posts
  const steel = new Color(road.rail);
  const accent = new Color(road.railAccent);
  for (const side of [-1, 1]) {
    const offset = (i: number) => side * path.barrierAt(i * path.spacing);
    const outside = (i: number) => offset(i) + side * 0.06;
    const beam = (i: number) => (Math.floor(i / 8) % 4 === 0 ? accent : steel);
    add(strip(path, { offset, y: 0.62 }, { offset: outside, y: 0.95 }, beam), 0, true, 0.5);
    add(strip(path, { offset, y: 0.22 }, { offset: outside, y: 0.52 }, () => steel), 0, true, 0.5);
  }
  const every = 2;
  const perSide = Math.floor(path.samples.length / every);
  const posts = new InstancedMesh(
    new BoxGeometry(0.12, 1, 0.12),
    new MeshStandardMaterial({ color: 0x6d7276, roughness: 0.7 }),
    perSide * 2,
  );
  const matrix = new Matrix4();
  for (let i = 0; i < perSide * 2; i++) {
    const index = (i % perSide) * every;
    const s = path.at(index);
    const offset = (i < perSide ? -1 : 1) * (path.barrierAt(index * path.spacing) + 0.14);
    matrix.makeRotationY(Math.atan2(s.tx, s.tz)).setPosition(s.x + s.rx * offset, s.y + 0.45, s.z + s.rz * offset);
    if (isMissing(path, index)) matrix.makeScale(0, 0, 0);
    posts.setMatrixAt(i, matrix);
  }
  posts.castShadow = true;
  posts.frustumCulled = false;
  group.add(posts);

  if (path.config.stunts) group.add(createStuntRoad(path));
  if (road.glow) group.add(createRailGlow(path, road.glow));
  group.add(createStartLine(path));
  return group;
}

function createStartLine(path: TrackPath): Mesh {
  const mesh = new MeshBuilder();
  const s = path.at(0);
  const colors = [new Color(0xf0eee6), new Color(0x202126)];
  const half = path.config.roadHalfWidth - 0.6;
  const columns = 16;
  const size = (half * 2) / columns;
  const at = (across: number, along: number) => [
    s.x + s.rx * across + s.tx * along, s.y + 0.012, s.z + s.rz * across + s.tz * along,
  ];
  for (let col = 0; col < columns; col++) {
    for (let row = 0; row < 3; row++) {
      const x = -half + col * size;
      const z = (row - 1.5) * size;
      mesh.quad(at(x, z), at(x + size, z), at(x + size, z + size), at(x, z + size), colors[(col + row) % 2]);
    }
  }
  const line = new Mesh(
    mesh.build(),
    new MeshStandardMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }),
  );
  line.receiveShadow = true;
  return line;
}

/** Neon tubes on the rails, and the light they throw on the ground. */
function createRailGlow(path: TrackPath, glow: [number, number]): Group {
  const group = new Group();
  const { barrierOffset } = path.config;
  const colors = glow.map((c) => new Color(c));
  const section = (i: number) => colors[Math.floor(i / 40) % 2];
  const tube = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, toneMapped: false });
  const light = new MeshBasicMaterial({
    vertexColors: true, toneMapped: false, transparent: true, blending: AdditiveBlending, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8,
  });
  for (const side of [-1, 1]) {
    const offset = side * (barrierOffset - 0.02);
    group.add(new Mesh(strip(path, { offset, y: 0.98 }, { offset, y: 1.1 }, section), tube));
    // Bands that get weaker towards the road
    const bands = [0.34, 0.2, 0.11, 0.05];
    bands.forEach((strength, k) => {
      const dimmed = colors.map((c) => c.clone().multiplyScalar(strength));
      const [a, b] = [side * (barrierOffset - k * 1.4), side * (barrierOffset - (k + 1) * 1.4)].sort((p, q) => p - q);
      group.add(new Mesh(strip(path, { offset: a, y: 0.015 }, { offset: b, y: 0.015 }, (i) => dimmed[Math.floor(i / 40) % 2]), light));
    });
  }
  return group;
}
