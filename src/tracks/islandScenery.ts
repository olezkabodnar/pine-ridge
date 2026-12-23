import {
  BoxGeometry, BufferGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DodecahedronGeometry, DoubleSide, Group,
  IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion,
  RingGeometry, Shape, ShapeGeometry, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { stuntConfig, type Stunts } from '../config/stunts';
import { merge, MeshBuilder, paint } from '../core/geometry';
import { clamp, createRandom, lerp, mod } from '../core/math';
import { SmokePool } from '../vehicles/SmokePool';
import type { Scenery } from './scenery';
import { box, clouds, flat, glowing, scatter, type KeepOut } from './sceneryKit';
import type { Terrain } from './terrain';
import type { Gap, TrackPath } from './TrackPath';

const SEA = stuntConfig.liquid;
const LAVA = [0xff5a12, 0xff7d1a, 0xffa628, 0xf23d0c].map((c) => new Color(c));
/** Puffs near the camera shrink; these are never near it. */
const FAR_AWAY = new Vector3(0, 1e6, 0);

/** Moves with time, `clock` being the race time. */
type Moving = { object: Object3D; update(dt: number, clock: number): void };

export function createIsland(path: TrackPath, terrain: Terrain, keepOut: KeepOut[]): Scenery {
  const group = new Group();
  const stunts = path.config.stunts!;
  const { minX, maxX, minZ, maxZ } = terrain.bounds;
  const [cx, cz] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  const river = createRiver(path, terrain, stunts);
  keepOut.push(...river.keepOut);

  const splashes = new SmokePool(group, 90, 0xf2fbff, 0.8);
  const fire = new SmokePool(group, 160, 0xff6a1a, 0.9);
  const moving: Moving[] = [
    createSea(cx, cz),
    createSharks(path, splashes),
    createVolcano(stunts.volcano),
    createBombs(path, stunts, fire),
    createBoostPads(path, stunts),
    river,
  ];
  group.add(
    ...moving.map((m) => m.object),
    createSharkArch(path),
    createLoopFrame(path),
    clouds(cx, cz, 0xffffff),
    scatter(terrain, palm(), 340, 3, keepOut, { near: 20, far: 95, minScale: 0.8, maxScale: 1.5, sink: 0.3, maxHeight: 14, minHeight: -1.6, clump: 0.5 }),
    scatter(terrain, bush(), 260, 9, keepOut, { near: 20, far: 95, minScale: 0.5, maxScale: 1.4, sink: 0.2, maxHeight: 22, minHeight: 0.5, clump: 0.7 }),
    scatter(terrain, paint(new DodecahedronGeometry(1).scale(1.2, 0.7, 1), 0x6b5852), 260, 17, keepOut, { near: 19, far: 260, minScale: 0.4, maxScale: 2.4, sink: 0.2, maxHeight: 90, minHeight: -4, clump: 1 }),
  );

  return {
    group,
    update(dt, clock) {
      for (const m of moving) m.update(dt, clock);
      splashes.update(FAR_AWAY, dt);
      fire.update(FAR_AWAY, dt);
    },
    splash: (x, z, into, y = SEA) => burst(into === 'sharks' ? splashes : fire, x, y, z, 26, 9),
  };
}

function burst(pool: SmokePool, x: number, y: number, z: number, count: number, power: number): void {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const out = Math.random() * power * 0.5;
    pool.emit(
      new Vector3(x, y, z), new Vector3(Math.cos(angle) * out, power * (0.3 + Math.random() * 0.7), Math.sin(angle) * out),
      0.4 + Math.random() * 0.7, 0.5 + Math.random() * 0.5,
    );
  }
}

/** Low-poly waves near the island, and a flat sea out to the horizon. */
function createSea(cx: number, cz: number): Moving {
  const object = new Group();
  const deep = new Mesh(new CircleGeometry(4000, 40).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x1a86b8, roughness: 0.5 }));
  deep.position.set(cx, SEA - 1.6, cz);
  const geometry = new PlaneGeometry(1500, 1500, 84, 84).rotateX(-Math.PI / 2);
  const waves = new Mesh(geometry, new MeshStandardMaterial({ color: 0x2cc3d8, roughness: 0.22, flatShading: true, transparent: true, opacity: 0.8 }));
  waves.position.set(cx, SEA, cz);
  waves.receiveShadow = true;
  object.add(deep, waves);
  const position = geometry.getAttribute('position');
  const phases = Array.from({ length: position.count }, (_, i) => position.getX(i) * 0.09 + Math.sin(position.getZ(i) * 0.05) * 4);
  let time = 0;
  return {
    object,
    update(dt) {
      time += dt;
      for (let i = 0; i < phases.length; i++) position.setY(i, Math.sin(phases[i] + time * 1.3) * 0.16);
      position.needsUpdate = true;
    },
  };
}

/** Lies along +Z, about 5 m long. The waterline is at its middle. */
function sharkShape(): BufferGeometry {
  const skin = 0x5d7f95;
  const fin = (points: [number, number][], thickness: number) => {
    const shape = new Shape();
    points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
    const side = new ShapeGeometry(shape).rotateY(-Math.PI / 2);
    return [side.clone().translate(thickness, 0, 0), side.scale(-1, 1, 1).translate(-thickness, 0, 0)];
  };
  const back = fin([[-0.7, 0.4], [0.7, 0.4], [-0.55, 1.75]], 0.03);
  const tail = fin([[-2.1, 0], [-3.2, 1.3], [-2.75, 0], [-3.1, -0.8]], 0.03);
  return merge([
    paint(new SphereGeometry(1, 10, 7).scale(0.62, 0.62, 2.5), skin),
    paint(new SphereGeometry(1, 10, 7).scale(0.55, 0.5, 2.3).translate(0, -0.18, 0.05), 0xe9f1f4),
    ...[...back, ...tail].map((g) => paint(g, 0x4a687c)),
    ...[-1, 1].map((s) => paint(new ConeGeometry(0.4, 1.5, 4).scale(1, 1, 0.25).rotateZ(s * 2).translate(s * 0.95, -0.25, 0.5), skin)),
    ...[-1, 1].map((s) => paint(new IcosahedronGeometry(0.09, 0).translate(s * 0.42, 0.18, 1.7), 0x14181c)),
    // Open mouth
    paint(new SphereGeometry(0.42, 8, 5).scale(0.9, 0.5, 1).translate(0, -0.3, 1.85), 0x9c2b34),
    ...[-0.24, -0.08, 0.08, 0.24].map((x) => paint(new ConeGeometry(0.06, 0.2, 4).rotateX(Math.PI).translate(x, -0.2, 2.24 - Math.abs(x) * 0.4), 0xffffff)),
  ]);
}

/** Some circle in the pool with only the fin showing, others leap across the gap. */
function createSharks(path: TrackPath, splashes: SmokePool): Moving {
  const object = new Group();
  const geometry = sharkShape();
  const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.4, side: DoubleSide });
  const pools = path.gaps.filter((g) => g.over === 'sharks').map((g) => path.pointAt((g.from + g.to) / 2, 0));
  const swimmers: { mesh: Mesh; x: number; z: number; a: number; b: number; turn: number; speed: number; phase: number }[] = [];
  const leapers: { mesh: Mesh; pool: (typeof pools)[number]; along: number; side: number; every: number; phase: number; up: boolean }[] = [];
  const shark = (size: number) => {
    const mesh = new Mesh(geometry, material);
    mesh.scale.setScalar(size);
    mesh.castShadow = true;
    object.add(mesh);
    return mesh;
  };
  for (const pool of pools) {
    const turn = Math.atan2(pool.tx, pool.tz);
    for (let i = 0; i < 7; i++) {
      const wide = i < 4;
      swimmers.push({
        mesh: shark(1.1 + (i % 3) * 0.3), x: pool.x, z: pool.z, turn, phase: i * 1.7,
        a: wide ? 5 + i * 1.8 : 9, b: wide ? 9 + i * 4 : 26 + i * 8, speed: (i % 2 ? -1 : 1) * (0.5 - i * 0.045),
      });
    }
    [-6, 5].forEach((along, i) => leapers.push({ mesh: shark(1.7), pool, along, side: i ? 1 : -1, every: 4.2, phase: i * 2.1, up: false }));
  }
  let time = 0;
  return {
    object,
    update(dt) {
      time += dt;
      for (const { mesh, x, z, a, b, turn, speed, phase } of swimmers) {
        const angle = time * speed + phase;
        const [u, v] = [Math.sin(angle) * a, Math.cos(angle) * b];
        const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
        // `u` along the road, `v` across it
        mesh.position.set(x + sin * u - cos * v, SEA - 0.35 * mesh.scale.y, z + cos * u + sin * v);
        const [du, dv] = [Math.cos(angle) * a * speed, -Math.sin(angle) * b * speed];
        mesh.rotation.y = Math.atan2(sin * du - cos * dv, cos * du + sin * dv) + Math.sin(time * 6 + phase) * 0.12;
      }
      for (const l of leapers) {
        const t = mod(time + l.phase, l.every) / 1.7;
        const up = t < 1;
        const { pool, along, side } = l;
        const v = lerp(-13, 13, clamp(t, 0, 1)) * side;
        const at = { x: pool.x + pool.tx * along - pool.tz * v, z: pool.z + pool.tz * along + pool.tx * v };
        if (up !== l.up) burst(splashes, at.x, SEA, at.z, 14, 8);
        l.up = up;
        l.mesh.visible = up;
        l.mesh.position.set(at.x, SEA - 1.2 + 6.4 * 4 * t * (1 - t), at.z);
        const climb = Math.atan2(6.4 * 4 * (1 - 2 * t), 26);
        l.mesh.rotation.set(-climb, Math.atan2(-pool.tz * side, pool.tx * side), 0, 'YXZ');
      }
    },
  };
}

/** Smoke and glowing rocks from the crater. The mountain itself is part of the terrain. */
function createVolcano(volcano: Stunts['volcano']): Moving {
  const object = new Group();
  const { x, z, crater, height } = volcano;
  const top = height - 6;
  const lake = new Mesh(new CircleGeometry(crater * 0.95, 12).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: LAVA[1], toneMapped: false }));
  lake.position.set(x, top - 3, z);
  object.add(lake);

  const plume = new SmokePool(object, 70, 0x5b5152, 0.62);
  const rocks = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshBasicMaterial({ color: 0xffa02c, toneMapped: false }), 50);
  rocks.frustumCulled = false;
  object.add(rocks);
  const random = createRandom(31);
  const shots = Array.from({ length: rocks.count }, () => ({
    angle: random() * Math.PI * 2, out: 4 + random() * 15, up: 28 + random() * 26, start: random() * 5, size: 0.8 + random() * 1.7,
  }));
  const matrix = new Matrix4();
  let time = 0;
  let puffIn = 0;
  // Already smoking when the map is first seen
  for (let i = 0; i < 60; i++) puff(i * 0.16);

  function puff(age = 0): void {
    const drift = new Vector3(3 + Math.random() * 4, 9 + Math.random() * 5, (Math.random() - 0.5) * 5);
    const from = new Vector3(x + (Math.random() - 0.5) * crater, top + 2, z + (Math.random() - 0.5) * crater);
    plume.emit(from.addScaledVector(drift, age), drift, 9 + Math.random() * 9, 10);
  }

  return {
    object,
    update(dt) {
      time += dt;
      puffIn -= dt;
      if (puffIn <= 0) {
        puffIn = 0.16;
        puff();
      }
      plume.update(FAR_AWAY, dt);
      lake.material.color.copy(LAVA[1]).lerp(LAVA[2], 0.5 + 0.5 * Math.sin(time * 2.2));
      // Stronger and weaker eruptions
      const power = 0.7 + 0.3 * Math.sin(time * 0.7);
      shots.forEach((s, i) => {
        const t = mod(time + s.start, 5);
        const y = s.up * power * t - 9 * t * t;
        const size = y < -12 ? 0 : s.size;
        matrix.makeScale(size, size, size).setPosition(x + Math.cos(s.angle) * s.out * t, top + y, z + Math.sin(s.angle) * s.out * t);
        rocks.setMatrixAt(i, matrix);
      });
      rocks.instanceMatrix.needsUpdate = true;
    },
  };
}

/** A stream of lava from the crater to the pool below the jump, and the pool itself. */
function createRiver(path: TrackPath, terrain: Terrain, { volcano }: Stunts): Moving & { keepOut: KeepOut[] } {
  const mesh = new MeshBuilder();
  const keepOut: KeepOut[] = [];
  const random = createRandom(77);
  const color = () => LAVA[Math.floor(random() * LAVA.length)];
  const pools = path.gaps.filter((g: Gap) => g.over === 'lava');
  for (const gap of pools) {
    const p = path.pointAt((gap.from + gap.to) / 2, 0);
    const y = SEA + 0.35;
    const at = (along: number, across: number) => [p.x + p.tx * along - p.tz * across, y, p.z + p.tz * along + p.tx * across];
    const cell = 5;
    for (let a = -30; a < 30; a += cell) {
      for (let c = -55; c < 55; c += cell) {
        mesh.triangle(at(a, c), at(a, c + cell), at(a + cell, c), color());
        mesh.triangle(at(a + cell, c), at(a, c + cell), at(a + cell, c + cell), color());
      }
    }

    // Down the mountain in gentle bends, on top of the ground
    const [dx, dz] = [p.x - volcano.x, p.z - volcano.z];
    const length = Math.hypot(dx, dz);
    const [ux, uz] = [dx / length, dz / length];
    const step = 3;
    const middle = (d: number) => Math.sin(d * 0.055) * 9 * Math.min(1, (d - volcano.crater) / 40) * Math.min(1, Math.max(0, length - 45 - d) / 40);
    const point = (d: number, side: number) => {
      const across = middle(d) + side * lerp(3, 6.5, d / length);
      const [x, z] = [volcano.x + ux * d - uz * across, volcano.z + uz * d + ux * across];
      return [x, Math.max(y - 0.2, terrain.heightAt(x, z) + 0.7), z];
    };
    for (let d = volcano.crater - 4; d < length - 25; d += step) {
      for (let side = -1; side < 1; side += 0.5) {
        mesh.quad(point(d, side), point(d, side + 0.5), point(d + step, side + 0.5), point(d + step, side), color());
      }
      const [x, , z] = point(d, 0);
      keepOut.push({ x, z, radius: 10 });
    }
  }
  // Short streams on the other sides, only to look at
  for (const [angle, reach] of [[2.7, 0.62], [3.9, 0.75], [5.2, 0.55], [1.4, 0.6]]) {
    const point = (d: number, side: number) => {
      const across = Math.sin(d * 0.09 + angle) * 3 + side * 2.6 * (1 - d / (volcano.radius * reach + 8)) + side * 0.8;
      const [x, z] = [volcano.x + Math.cos(angle) * d - Math.sin(angle) * across, volcano.z + Math.sin(angle) * d + Math.cos(angle) * across];
      return [x, terrain.heightAt(x, z) + 0.7, z];
    };
    for (let d = volcano.crater - 4; d < volcano.radius * reach; d += 3) {
      for (const side of [-1, 0]) mesh.quad(point(d, side), point(d, side + 1), point(d + 3, side + 1), point(d + 3, side), color());
    }
  }
  const material = new MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: DoubleSide });
  let time = 0;
  return {
    object: new Mesh(mesh.build(), material),
    keepOut,
    update(dt) {
      time += dt;
      material.color.setScalar(0.92 + 0.1 * Math.sin(time * 2.6));
    },
  };
}

/** Rocks thrown from the volcano, each with a mark on the road where it will land. */
function createBombs(path: TrackPath, { bombs, volcano }: Stunts, fire: SmokePool): Moving {
  const object = new Group();
  const { radius, warning } = stuntConfig.bomb;
  const mark = merge([
    paint(new RingGeometry(radius * 0.82, radius, 24).rotateX(-Math.PI / 2), 0xffffff),
    paint(new RingGeometry(radius * 0.3, radius * 0.42, 16).rotateX(-Math.PI / 2), 0xffffff),
    paint(new CircleGeometry(radius * 0.82, 24).rotateX(-Math.PI / 2).translate(0, -0.01, 0), 0xc4100a),
  ]);
  const markMaterial = new MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 0.85, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -24 });
  const rock = merge([
    paint(new DodecahedronGeometry(1.3), 0xff6a14),
    ...[[0.8, 0.5, 0.6], [-0.7, 0.6, 0.6], [0.1, -0.8, 0.9], [0.3, 0.9, -0.7]].map(([x, y, z]) => paint(new DodecahedronGeometry(0.75).translate(x, y, z), 0x3a2622)),
  ]);
  const items = bombs.map((bomb) => {
    const { x, y, z, tx, tz } = path.pointAt(bomb.at, bomb.side);
    const sign = new Mesh(mark, markMaterial);
    const stone = new Mesh(rock, glowing());
    sign.position.set(x, y + 0.06, z);
    sign.rotation.set(-Math.atan(path.project(x, z).grade), Math.atan2(tx, tz), 0, 'YXZ');
    sign.visible = stone.visible = false;
    object.add(sign, stone);
    return { ...bomb, x, y, z, sign, stone, landed: 0, smokeIn: 0 };
  });
  return {
    object,
    update(dt, clock) {
      for (const b of items) {
        const since = clock - b.first;
        const wait = since < 0 ? -since : b.every - mod(since, b.every);
        const flying = wait < warning;
        b.sign.visible = b.stone.visible = flying;
        const landed = Math.floor(since / b.every);
        if (landed > b.landed || (landed === 0 && b.landed < 0)) burst(fire, b.x, b.y + 0.4, b.z, 22, 9);
        b.landed = landed;
        if (!flying) continue;
        const t = 1 - wait / warning;
        b.sign.scale.setScalar(lerp(0.5, 1, Math.min(1, t * 4)) * (1 + 0.06 * Math.sin(clock * 22)));
        b.stone.position.set(lerp(volcano.x, b.x, t), lerp(volcano.height, b.y + 0.8, t) + 70 * t * (1 - t), lerp(volcano.z, b.z, t));
        b.stone.rotation.set(clock * 5, clock * 3, 0);
        b.smokeIn -= dt;
        if (b.smokeIn > 0) continue;
        b.smokeIn = 0.04;
        fire.emit(b.stone.position.clone(), new Vector3(0, 1, 0), 1, 0.5);
      }
    },
  };
}

/** Arrows that light up one after the other. */
function createBoostPads(path: TrackPath, { boosts }: Stunts): Moving {
  const object = new Group();
  const { halfWidth: w, length } = stuntConfig.boost;
  const layer = (n: number) => ({ polygonOffset: true, polygonOffsetFactor: -n, polygonOffsetUnits: -n * 4 });
  const base = new MeshStandardMaterial({ color: 0x1b2350, roughness: 0.5, ...layer(3) });
  const rows = 4;
  const arrows = Array.from({ length: rows }, () => new MeshBasicMaterial({ toneMapped: false, side: DoubleSide, ...layer(5) }));
  const chevron = new Shape();
  // Points to -Y, which becomes +Z once it lies down
  chevron.moveTo(-w * 0.8, 0.9).lineTo(0, -0.5).lineTo(w * 0.8, 0.9).lineTo(w * 0.8, -0.1).lineTo(0, -1.5).lineTo(-w * 0.8, -0.1);
  const arrow = new ShapeGeometry(chevron).rotateX(-Math.PI / 2);
  const plate = new PlaneGeometry(w * 2, length).rotateX(-Math.PI / 2);
  for (const { at, side } of boosts) {
    const p = path.pointAt(mod(at, path.length), side);
    const pad = new Group();
    pad.position.set(p.x, p.y + 0.03, p.z);
    pad.rotation.set(-Math.atan(path.project(p.x, p.z).grade), Math.atan2(p.tx, p.tz), 0, 'YXZ');
    const bottom = new Mesh(plate, base);
    bottom.receiveShadow = true;
    pad.add(bottom);
    arrows.forEach((material, i) => {
      const mesh = new Mesh(arrow, material);
      mesh.position.set(0, 0.02, ((i + 0.5) / rows - 0.5) * length + 0.3);
      pad.add(mesh);
    });
    object.add(pad);
  }
  const [dim, bright] = [new Color(0x1f8fa8), new Color(0x7dfcff)];
  let time = 0;
  return {
    object,
    update(dt) {
      time += dt;
      arrows.forEach((m, i) => m.color.copy(dim).lerp(bright, Math.max(0, Math.cos(time * 9 - i * 1.4)) ** 2));
    },
  };
}

/** The road goes through the open mouth of a giant shark before the jump over the pool. */
function createSharkArch(path: TrackPath): Mesh {
  const gap = path.gaps.find((g) => g.over === 'sharks')!;
  const p = path.pointAt(gap.from - stuntConfig.jump.ramp - 14, 0);
  const r = path.config.barrierOffset + 1.6;
  const skin = 0x3f7fa6;
  const parts: BufferGeometry[] = [
    // Head: a half pipe that gets narrower towards the back of the neck
    paint(new CylinderGeometry(r + 1.8, r + 3.2, 16, 14, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, 0, 8), skin),
    paint(new CylinderGeometry(r + 0.4, r + 0.4, 16, 14, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2).translate(0, 0, 8), 0xa8323c),
    paint(new TorusGeometry(r + 1.7, 1.6, 6, 16, Math.PI), 0xe8f0f3),
    paint(new ConeGeometry(4.6, 11, 4).scale(0.22, 1, 1).rotateX(0.5).translate(0, r + 6.5, 9), skin),
  ];
  for (let i = 1; i < 14; i++) {
    const angle = (Math.PI * i) / 14;
    const tooth = new ConeGeometry(0.95, 2.7, 4).rotateZ(angle + Math.PI / 2).translate(Math.cos(angle) * (r - 0.9), Math.sin(angle) * (r - 0.9), -0.6);
    parts.push(paint(tooth, 0xffffff));
  }
  for (const side of [-1, 1]) {
    const [x, y] = [Math.cos(0.95) * (r + 2.8) * side, Math.sin(0.95) * (r + 2.8)];
    parts.push(paint(new SphereGeometry(1.7, 8, 6).translate(x, y, 2.2), 0xffffff));
    parts.push(paint(new SphereGeometry(0.95, 8, 6).translate(x * 1.04, y * 1.03, 0.9), 0x101418));
    // Angry eyebrow
    parts.push(paint(new BoxGeometry(4, 0.8, 1.6).rotateZ(side * 0.55).translate(x * 0.96, y + 1.7, 1.4), 0x2c5d7c));
    for (let k = 0; k < 3; k++) parts.push(box(0.5, 5, 0.6, side * (r + 2.2 - k * 0.25), 5.4, 8 + k * 2.2, 0x2c5d7c));
  }
  const mesh = new Mesh(merge(parts), new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.55, side: DoubleSide }));
  // Its face looks at the cars that come towards it
  mesh.quaternion.copy(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(p.tx, p.tz)));
  mesh.position.set(p.x, p.y - 0.6, p.z);
  mesh.castShadow = true;
  return mesh;
}

/** Posts that hold up the loop. */
function createLoopFrame(path: TrackPath): Mesh {
  const loop = path.loop!;
  const { radius } = stuntConfig.loop;
  const p = path.pointAt((loop.from + loop.to) / 2, 0);
  const x = 13;
  const top = radius * 2 + 2.5;
  const parts: BufferGeometry[] = [box(x * 2 + 2, 1.2, 1.6, 0, top, 0, 0xffd21f)];
  for (const side of [-1, 1]) {
    for (const lean of [-1, 1]) {
      parts.push(paint(new CylinderGeometry(0.55, 0.8, top + 4, 8).translate(0, top / 2 - 2, 0).rotateX(lean * 0.2).translate(side * x, 0, lean * -5.6 * 1.06), 0x1f5fe0));
    }
    for (const y of [9, 18]) parts.push(box(0.7, 0.7, 11 - y * 0.36, side * x, y, 0, 0xffd21f));
    parts.push(paint(new TorusGeometry(1.8, 0.7, 6, 14).translate(side * x, top + 1, 0), 0xe8322a));
  }
  const mesh = new Mesh(merge(parts), flat());
  mesh.position.set(p.x, p.y, p.z);
  mesh.rotation.y = Math.atan2(p.tx, p.tz);
  mesh.castShadow = true;
  return mesh;
}

function palm(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  let [x, y] = [0, 0];
  for (let i = 0; i < 6; i++) {
    const lean = i * 0.07;
    parts.push(paint(new CylinderGeometry(0.2 - i * 0.015, 0.29 - i * 0.015, 1.35, 6).rotateZ(-lean).translate(x, y + 0.6, 0), i % 2 ? 0x9a7446 : 0x8a663c));
    x += Math.sin(lean) * 1.2;
    y += Math.cos(lean) * 1.2;
  }
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const leaf = [
      new ConeGeometry(0.55, 2, 4).scale(1, 1, 0.16).rotateX(Math.PI / 2 - 0.35).translate(0, 0.35, 1),
      new ConeGeometry(0.5, 2.1, 4).scale(1, 1, 0.16).rotateX(Math.PI / 2 + 0.55).translate(0, 0.1, 2.5),
    ];
    for (const g of leaf) parts.push(paint(g.rotateY(angle).translate(x, y, 0), i % 2 ? 0x3f9a45 : 0x52ad4e));
  }
  for (const [dx, dz] of [[0.3, 0.1], [-0.2, 0.3], [0, -0.3]]) parts.push(paint(new IcosahedronGeometry(0.2, 0).translate(x + dx, y - 0.15, dz), 0x6a4426));
  return merge(parts);
}

function bush(): BufferGeometry {
  return merge([
    paint(new IcosahedronGeometry(1, 0).scale(1.2, 0.8, 1), 0x4a9a48),
    paint(new IcosahedronGeometry(0.7, 0).translate(0.9, 0, 0.4), 0x5cae52),
    ...[[0, 0.75, 0.3], [0.7, 0.45, 0.8], [-0.6, 0.5, 0.5]].map(([x, y, z], i) => paint(new IcosahedronGeometry(0.17, 0).translate(x, y, z), i % 2 ? 0xffd44a : 0xff5f8a)),
  ]);
}
