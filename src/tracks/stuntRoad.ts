import { Color, DoubleSide, Group, Mesh, MeshStandardMaterial } from 'three';
import { stuntConfig } from '../config/stunts';
import { MeshBuilder } from '../core/geometry';
import { THEMES } from './themes';
import { VERGE_MARGIN } from './trackMesh';
import type { TrackPath } from './TrackPath';

const YELLOW = new Color(0xffd21f);

/** The parts of a toy track that a normal road does not have: the loop, and the ends of the road at jumps. */
export function createStuntRoad(path: TrackPath): Group {
  const { road } = THEMES[path.config.theme];
  const outer = path.config.barrierOffset + VERGE_MARGIN;
  const orange = new Color(road.asphalt);
  const blue = new Color(road.edge ?? road.rail);
  const mesh = new MeshBuilder();
  const flat = new MeshBuilder();

  // Striped walls where the road stops
  for (const { from, to } of path.gaps) {
    for (const d of [from, to]) {
      const s = path.at(Math.round(d / path.spacing));
      const at = (side: number, y: number) => [s.x + s.rx * side, y, s.z + s.rz * side];
      const stripes = 16;
      for (let i = 0; i < stripes; i++) {
        const [a, b] = [i, i + 1].map((k) => -outer + (outer * 2 * k) / stripes);
        mesh.quad(at(a, s.y), at(b, s.y), at(b, s.y - 1), at(a, s.y - 1), i % 2 ? YELLOW : blue);
        mesh.quad(at(a, s.y - 1), at(b, s.y - 1), at(b, s.base - 10), at(a, s.base - 10), orange.clone().multiplyScalar(i % 2 ? 0.8 : 0.72));
      }
      // Slanted sides below the verge
      for (const side of [-1, 1]) {
        const foot = [s.x + s.rx * side * (outer + 5), s.base - 10, s.z + s.rz * side * (outer + 5)];
        mesh.triangle(at(side * outer, s.y), at(side * outer, s.base - 10), foot, blue);
      }
    }
  }

  const { loop } = path;
  if (loop) {
    const { roadHalfWidth: half } = path.config;
    const { wall } = stuntConfig.loop;
    const steps = 110;
    const length = loop.to - loop.from;
    /** `lift` is the height above the surface, towards the middle of the loop. */
    const at = (step: number, side: number, lift: number) => {
      const { position: p, up } = loop.shape.frame((length * step) / steps, side);
      return [p.x + up.x * lift, p.y + up.y * lift, p.z + up.z * lift];
    };
    const band = (i: number, a: number, b: number, liftA: number, liftB: number, color: Color) =>
      mesh.quad(at(i, a, liftA), at(i, b, liftB), at(i + 1, b, liftB), at(i + 1, a, liftA), color);
    for (let i = 0; i < steps; i++) {
      const shade = orange.clone().multiplyScalar(Math.floor(i / 3) % 2 ? 1 : 0.93);
      band(i, -half, 0, 0.02, 0.02, shade);
      band(i, 0, half, 0.02, 0.02, shade);
      if (i % 6 < 3) band(i, -0.15, 0.15, 0.05, 0.05, YELLOW);
      for (const side of [-1, 1]) {
        band(i, side * half, side * wall, 0.02, 0.15, blue);
        band(i, side * wall, side * (wall + 0.15), 0.15, 0.95, Math.floor(i / 4) % 4 === 0 ? YELLOW : blue);
      }
    }
    // Sand below it
    const sand = new Color(road.verge[0]);
    const [first, last] = [loop.from, loop.to].map((d) => path.at(Math.round(d / path.spacing)));
    const ground = (s: typeof first, side: number, y: number) => [s.x + s.rx * side, s.y + y, s.z + s.rz * side];
    flat.quad(ground(first, -outer, -0.04), ground(first, outer, -0.04), ground(last, outer, -0.04), ground(last, -outer, -0.04), sand);
    for (const side of [-1, 1]) {
      flat.quad(ground(first, side * outer, -0.04), ground(first, side * (outer + 5), -4), ground(last, side * (outer + 5), -4), ground(last, side * outer, -0.04), sand);
    }
  }

  const group = new Group();
  const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.45, side: DoubleSide });
  for (const builder of [mesh, flat]) {
    const part = new Mesh(builder.build(), material);
    part.castShadow = builder === mesh;
    part.receiveShadow = true;
    group.add(part);
  }
  return group;
}
