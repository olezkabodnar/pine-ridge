import {
  BoxGeometry, Color, ConeGeometry, CylinderGeometry, IcosahedronGeometry, InstancedMesh, Matrix4, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, Quaternion, Vector3, type BufferGeometry, type Material,
} from 'three';
import { merge, paint } from '../core/geometry';
import { createRandom, lerp, mod } from '../core/math';
import type { Terrain } from './terrain';
import type { TrackPath } from './TrackPath';

/** Building blocks shared by the scenery of all maps. */

export const flat = () => new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.9 });
/** For things that light up: not darkened by night, nor dulled by the camera's tone mapping. */
export const glowing = () => new MeshBasicMaterial({ vertexColors: true, toneMapped: false });

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) =>
  paint(new BoxGeometry(w, h, d).translate(x, y, z), color);

/** With `snow`, each layer of branches gets a white top. */
export function pine(greens: [number, number, number, number], snow?: number): BufferGeometry {
  const layers = [[2.3, 3.2, 2.7], [1.8, 2.8, 4.5], [1.25, 2.4, 6.1], [0.7, 1.7, 7.5]];
  return merge([
    paint(new CylinderGeometry(0.22, 0.34, 1.8, 6).translate(0, 0.7, 0), 0x6b4a35),
    ...layers.flatMap(([radius, h, y], i) => {
      const parts = [paint(new ConeGeometry(radius, h, 7).rotateY(i * 0.7).translate(0, y, 0), greens[i])];
      if (snow !== undefined) parts.push(paint(new ConeGeometry(radius * 0.74, h * 0.72, 7).rotateY(i * 0.7).translate(0, y + h * 0.17, 0), snow));
      return parts;
    }),
  ]);
}

/** Middle of the longest straight, not counting the one with the start line. */
export function longestStraight(path: TrackPath): { from: number; to: number } {
  let best = { from: 0, to: 0 };
  let from = -1;
  const last = Math.round((path.length - 120) / path.spacing);
  for (let i = Math.round(120 / path.spacing); i <= last; i++) {
    const straight = Math.abs(path.at(i).curvature) < 1 / 400;
    if (straight && from < 0) from = i;
    if (from >= 0 && (!straight || i === last)) {
      if (i - from > best.to - best.from) best = { from, to: i };
      from = -1;
    }
  }
  return { from: best.from * path.spacing, to: best.to * path.spacing };
}

/** Things that must not have trees growing through them. */
export interface KeepOut { x: number; z: number; radius: number }

/** Places many copies of one shape at random, away from the track. */
export function scatter(
  terrain: Terrain, geometry: BufferGeometry, count: number, seed: number, keepOut: KeepOut[],
  options: { near: number; far: number; minScale: number; maxScale: number; sink: number; maxHeight: number; clump: number; material?: Material; minHeight?: number },
): InstancedMesh {
  const random = createRandom(seed);
  const mesh = new InstancedMesh(geometry, options.material ?? flat(), count);
  const { minX, maxX, minZ, maxZ } = terrain.bounds;
  const item = new Object3D();
  let placed = 0;
  for (let tries = 0; tries < count * 30 && placed < count; tries++) {
    const x = lerp(minX, maxX, random());
    const z = lerp(minZ, maxZ, random());
    if (Math.sin(x * 0.035 + seed) * Math.cos(z * 0.041) < options.clump * (random() * 2 - 1.2)) continue;
    const d = terrain.distanceToTrack(x, z);
    if (d < options.near || d > options.far) continue;
    if (keepOut.some((k) => Math.hypot(k.x - x, k.z - z) < k.radius)) continue;
    const y = terrain.heightAt(x, z);
    if (y > options.maxHeight || y < (options.minHeight ?? -Infinity)) continue;
    const scale = lerp(options.minScale, options.maxScale, random());
    item.position.set(x, y - options.sink, z);
    item.rotation.y = random() * Math.PI * 2;
    item.scale.set(scale, scale * lerp(0.85, 1.2, random()), scale);
    item.updateMatrix();
    mesh.setMatrixAt(placed, item.matrix);
    mesh.setColorAt(placed, new Color().setScalar(lerp(0.8, 1.15, random())));
    placed++;
  }
  mesh.count = placed;
  mesh.userData.scattered = true;
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  return mesh;
}

export function clouds(cx: number, cz: number, color: number): InstancedMesh {
  const random = createRandom(99);
  const puffs = 90;
  const mesh = new InstancedMesh(
    new IcosahedronGeometry(1, 1), new MeshBasicMaterial({ color, fog: false, transparent: true, opacity: 0.85 }), puffs,
  );
  const matrix = new Matrix4();
  for (let i = 0; i < puffs; i++) {
    const cloud = Math.floor(i / 6);
    const angle = cloud * 2.4;
    const distance = 520 + mod(cloud * 137, 420);
    const size = 22 + random() * 26;
    matrix.compose(
      new Vector3(
        cx + Math.cos(angle) * distance + (random() - 0.5) * 110,
        250 + mod(cloud * 53, 110) + random() * 10,
        cz + Math.sin(angle) * distance + (random() - 0.5) * 60,
      ),
      new Quaternion(),
      new Vector3(size * 1.6, size * 0.45, size),
    );
    mesh.setMatrixAt(i, matrix);
  }
  mesh.frustumCulled = false;
  return mesh;
}
