import {
  BoxGeometry, BufferAttribute, BufferGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Group,
  IcosahedronGeometry, Matrix4, Mesh, MeshStandardMaterial, Points, ShaderMaterial, TorusGeometry,
} from 'three';
import { merge, paint } from '../core/geometry';
import { createRandom } from '../core/math';
import type { Scenery } from './scenery';
import { box, clouds, flat, glowing, longestStraight, pine, scatter, type KeepOut } from './sceneryKit';
import type { Terrain } from './terrain';
import type { TrackPath } from './TrackPath';

const SNOW = 0xf4f7fd;

export function createSnow(path: TrackPath, terrain: Terrain, keepOut: KeepOut[]): Scenery {
  const group = new Group();
  const { minX, maxX, minZ, maxZ } = terrain.bounds;
  const crystal = new MeshStandardMaterial({
    vertexColors: true, flatShading: true, roughness: 0.15, emissive: 0x2a78c8, emissiveIntensity: 0.55, transparent: true, opacity: 0.88,
  });
  const snowfall = createSnowfall();
  group.add(
    createIceTunnel(path),
    createCabins(path, terrain, keepOut),
    clouds((minX + maxX) / 2, (minZ + maxZ) / 2, 0xf0c4cf),
    scatter(terrain, pine([0x35524f, 0x3b5b57, 0x43655f, 0x4b7068], SNOW), 1500, 5, keepOut, { near: 21, far: 330, minScale: 0.8, maxScale: 1.8, sink: 0.3, maxHeight: 95, clump: 0.7 }),
    scatter(terrain, iceCrystals(), 110, 23, keepOut, { near: 20, far: 90, minScale: 0.6, maxScale: 1.9, sink: 0.4, maxHeight: 60, clump: 1, material: crystal }),
    scatter(terrain, snowyRock(), 230, 29, keepOut, { near: 19, far: 300, minScale: 0.5, maxScale: 2.6, sink: 0.2, maxHeight: 130, clump: 1 }),
    scatter(terrain, snowman(), 16, 31, keepOut, { near: 18, far: 23, minScale: 0.9, maxScale: 1.3, sink: 0.1, maxHeight: 60, clump: 1 }),
    snowfall.points,
  );
  return { group, update: (dt) => snowfall.fall(dt) };
}

/** Rings of ice over the longest straight, in one shape so they are quick to draw. */
function createIceTunnel(path: TrackPath): Mesh {
  const { barrierOffset } = path.config;
  const { from, to } = longestStraight(path);
  const middle = (from + to) / 2;
  const length = Math.min(84, to - from - 20);
  const ring = new TorusGeometry(barrierOffset + 3, 1.5, 5, 11, Math.PI);
  const icicle = new ConeGeometry(0.35, 2.6, 5).rotateX(Math.PI);
  const random = createRandom(13);
  const parts: BufferGeometry[] = [];
  let i = 0;
  for (let d = middle - length / 2; d <= middle + length / 2; d += 6, i++) {
    const p = path.pointAt(d, 0);
    const place = new Matrix4().makeRotationY(Math.atan2(p.tx, p.tz)).setPosition(p.x, p.y - 0.6, p.z);
    parts.push(paint(ring.clone().applyMatrix4(place), i % 2 ? 0x86bdea : 0xa9d6f5));
    for (let k = 0; k < 4; k++) {
      const angle = Math.PI * (0.25 + random() * 0.5);
      const size = 0.5 + random() * 0.8;
      const spike = icicle.clone().scale(size, size, size);
      spike.translate(Math.cos(angle) * (barrierOffset + 1), Math.sin(angle) * (barrierOffset + 1), (random() - 0.5) * 3);
      parts.push(paint(spike.applyMatrix4(place), 0x86bdea));
    }
  }
  return new Mesh(
    merge(parts),
    new MeshStandardMaterial({
      vertexColors: true, flatShading: true, roughness: 0.12, metalness: 0.1, emissive: 0x2468a8, emissiveIntensity: 0.4,
      transparent: true, opacity: 0.84,
    }),
  );
}

function createCabins(path: TrackPath, terrain: Terrain, keepOut: KeepOut[]): Group {
  const group = new Group();
  const roof = (side: number) => paint(new BoxGeometry(5.4, 0.5, 9.6).rotateZ(side * 0.62).translate(-side * 1.95, 5.05, 0), SNOW);
  const solid = merge([
    box(7, 4.6, 8, 0, 1.7, 0, 0x7a4d33),
    ...[0.6, 1.7, 2.8].map((y) => box(7.2, 0.16, 8.2, 0, y, 0, 0x5e3a27)),
    paint(new CylinderGeometry(0.05, 3.6, 2.6, 4, 1).rotateY(Math.PI / 4).scale(1.35, 1, 1.5).translate(0, 5.1, 0), 0x6c442d),
    roof(1),
    roof(-1),
    box(1, 3, 1, 1.8, 6.4, 2, 0x7b7f92),
    box(1.2, 0.35, 1.2, 1.8, 8, 2, SNOW),
    box(1.5, 2.4, 0.2, 0, 1.2, 4.02, 0x4a2d1f),
  ]);
  const windows = merge(
    [-1, 1].flatMap((s) => [
      box(1.2, 1.1, 0.12, s * 2.2, 2, 4.06, 0xffc863), box(1.2, 1.1, 0.12, s * 2.2, 2, -4.06, 0xffc863),
      box(0.12, 1.1, 1.3, s * 3.56, 2, 2, 0xffc863), box(0.12, 1.1, 1.3, s * 3.56, 2, -2, 0xffc863),
    ]),
  );
  const [wood, light] = [flat(), glowing()];
  const random = createRandom(77);
  for (let d = 130; d < path.length - 90; d += 105) {
    const side = random() < 0.5 ? -1 : 1;
    const p = path.pointAt(d, side * (29 + random() * 9));
    // Skip places that are close to another part of the road
    if (terrain.distanceToTrack(p.x, p.z) < 25) continue;
    const cabin = new Group();
    const body = new Mesh(solid, wood);
    body.castShadow = body.receiveShadow = true;
    cabin.add(body, new Mesh(windows, light));
    cabin.position.set(p.x, terrain.heightAt(p.x, p.z) + 0.3, p.z);
    cabin.rotation.y = Math.atan2(p.tx, p.tz) + (random() - 0.5) + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
    keepOut.push({ x: p.x, z: p.z, radius: 9 });
    group.add(cabin);
  }
  return group;
}

function iceCrystals(): BufferGeometry {
  const shard = (h: number, r: number, x: number, z: number, lean: number, color: number) =>
    merge([
      paint(new CylinderGeometry(r, r * 0.8, h, 5).translate(0, h / 2, 0).rotateZ(lean).translate(x, 0, z), color),
      paint(new ConeGeometry(r, r * 2, 5).translate(0, h + r, 0).rotateZ(lean).translate(x, 0, z), color),
    ]);
  return merge([
    shard(3.2, 0.5, 0, 0, 0.05, 0x9fd8ff), shard(2, 0.38, 0.7, 0.3, -0.4, 0x7cc0f5),
    shard(1.7, 0.34, -0.6, 0.4, 0.45, 0xb9e4ff), shard(1.2, 0.3, 0.1, -0.7, 0.2, 0x8fcbfa),
  ]);
}

function snowyRock(): BufferGeometry {
  return merge([
    paint(new DodecahedronGeometry(1).scale(1.2, 0.8, 1), 0x737b96),
    paint(new DodecahedronGeometry(0.88).scale(1.2, 0.5, 1).translate(0, 0.5, 0), SNOW),
  ]);
}

function snowman(): BufferGeometry {
  const ball = (r: number, y: number) => paint(new IcosahedronGeometry(r, 1).translate(0, y, 0), SNOW);
  const coal = (x: number, y: number, z: number) => box(0.12, 0.12, 0.12, x, y, z, 0x22242a);
  return merge([
    ball(0.95, 0.8), ball(0.68, 2.05), ball(0.46, 3),
    paint(new ConeGeometry(0.1, 0.6, 5).rotateX(Math.PI / 2).translate(0, 3, 0.65), 0xe8792b),
    coal(-0.16, 3.14, 0.42), coal(0.16, 3.14, 0.42), coal(0, 2.3, 0.64), coal(0, 2, 0.68),
    paint(new CylinderGeometry(0.5, 0.52, 0.2, 9).translate(0, 2.62, 0), 0xc7392f),
    paint(new CylinderGeometry(0.55, 0.55, 0.08, 9).translate(0, 3.38, 0), 0x22242a),
    paint(new CylinderGeometry(0.34, 0.36, 0.55, 9).translate(0, 3.65, 0), 0x22242a),
  ]);
}

/** Flakes in a box that moves with the camera, so it snows everywhere. */
function createSnowfall(): { points: Points; fall(dt: number): void } {
  const random = createRandom(3);
  const count = 2200;
  const size = 64;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < positions.length; i++) positions[i] = random() * size;
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, size: { value: size } },
    vertexShader: /* glsl */ `
      uniform float time, size;
      varying float vFade;
      void main() {
        vec3 drift = vec3(sin(time * 0.7 + position.y) * 0.8 + time * 1.5, -time * (3.0 + fract(position.x) * 2.0), sin(time * 0.5 + position.x) * 0.8);
        vec3 p = mod(position + drift - cameraPosition, size) - size * 0.5 + cameraPosition;
        vec4 view = viewMatrix * vec4(p, 1.0);
        float d = -view.z;
        vFade = smoothstep(size * 0.5, size * 0.3, d) * smoothstep(1.0, 4.0, d);
        gl_PointSize = clamp(120.0 / max(d, 1.0), 1.5, 14.0);
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: /* glsl */ `
      varying float vFade;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(1.0, 1.0, 1.0, smoothstep(0.5, 0.25, r) * vFade * 0.85);
      }`,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  return { points, fall: (dt) => { material.uniforms.time.value += dt; } };
}
