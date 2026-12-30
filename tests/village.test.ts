import { describe, expect, it } from 'vitest';
import { ROAD_HALF_WIDTH } from '../src/config/village';
import { noControls } from '../src/physics/carPhysics';
import { CENTRE_TREES, CROSSING, onStreet, RESERVED, STREET_LENGTH, STYLED, TREE_RADIUS } from '../src/village/centre';
import { FRANKA_BUILDINGS, FRANKA_FENCES, FRANKA_TREES, onFranka } from '../src/village/franka';
import { STEP, VillageDrive } from '../src/village/VillageDrive';
import { isInside, VillageMap } from '../src/village/VillageMap';

const map = new VillageMap();
const go = { ...noControls(), throttle: 1 };

describe('village map', () => {
  it('is the same on every load', () => {
    const again = new VillageMap();
    expect(again.houses).toEqual(map.houses);
    expect(again.fences).toEqual(map.fences);
    expect(again.treesIn(-20, 3)).toEqual(map.treesIn(-20, 3));
  });

  it('fills the streets with houses', () => {
    expect(map.houses.length).toBeGreaterThan(600);
    expect(map.fences.length).toBeGreaterThan(600);
    expect(map.poles.length).toBeGreaterThan(200);
  });

  it('keeps every street and lane open for a car', () => {
    const blocked: string[] = [];
    for (const road of map.roads) {
      const { points: p } = road;
      for (let i = 2; i < p.length; i += 2) {
        const length = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
        for (let d = 0; d < length; d += 2) {
          const [x, z] = [p[i - 2] + ((p[i] - p[i - 2]) * d) / length, p[i - 1] + ((p[i + 1] - p[i - 1]) * d) / length];
          if (map.touch(x, z, 1.1)) blocked.push(`${road.kind} ${road.name ?? ''} ${Math.round(x)},${Math.round(z)}`);
        }
      }
    }
    expect(blocked).toEqual([]);
  });

  it('knows the real streets by name', () => {
    const names = new Set(map.roads.map((r) => r.name));
    for (const name of ['вулиця Незламності', 'Козацька вулиця', 'Центральна вулиця']) expect(names).toContain(name);
  });

  it('has east on the right of north, so the village is not mirrored', () => {
    const middle = (name: string) => {
      const p = map.roads.filter((r) => r.name === name).flatMap((r) => r.points);
      return p.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0) / (p.length / 2);
    };
    // Nezlamnosti Street leaves the village to the east, and east is -X
    expect(middle('вулиця Незламності')).toBeLessThan(middle('Козацька вулиця'));
  });
});

describe('Ivana Franka Street', () => {
  it('has nothing on the road', () => {
    for (const t of FRANKA_TREES) {
      const spot = map.roadAt(t.x, t.z);
      if (spot) expect(spot.distance).toBeGreaterThan(spot.road.half + 1);
    }
    for (const { points: p } of FRANKA_FENCES) {
      for (let i = 2; i < p.length; i += 2) {
        for (let u = 0; u <= 1; u += 0.05) {
          const spot = map.roadAt(p[i - 2] + (p[i] - p[i - 2]) * u, p[i - 1] + (p[i + 1] - p[i - 1]) * u);
          if (spot) expect(spot.distance).toBeGreaterThan(spot.road.half + 0.5);
        }
      }
    }
  });

  it('keeps made-up houses off the ones from photos', () => {
    const near = map.houses.filter((h) => FRANKA_BUILDINGS.some((b) => Math.hypot(h.x - b.x, h.z - b.z) < (h.depth + b.depth) / 2 + 1));
    expect(near).toEqual([]);
  });

  it('lets a car in through the open gate and out again', () => {
    const drive = new VillageDrive(map);
    const [x, z] = onFranka(36.4, 3);
    const [tx, tz] = onFranka(31.6, 22);
    Object.assign(drive.car, { x, z, heading: Math.atan2(tx - x, tz - z), vx: 0, vz: 0 });
    const out = () => (drive.car.x - 845.9) * 0.889 - (drive.car.z - 1703.3) * 0.457;
    for (let i = 0; i < 6 / STEP && out() < 17; i++) drive.step({ ...go, throttle: 0.5 });
    expect(out()).toBeGreaterThan(17);
    for (let i = 0; i < 12 / STEP && out() > 5; i++) drive.step({ ...noControls(), brake: 1 });
    expect(out()).toBeLessThan(5);
  });

  it('stops a car at the blue fence', () => {
    const drive = new VillageDrive(map);
    const [x, z] = onFranka(26, 6.5);
    Object.assign(drive.car, { x, z, heading: Math.atan2(0.889, -0.457), vx: 0, vz: 0 });
    for (let i = 0; i < 3 / STEP; i++) drive.step(go);
    const out = (drive.car.x - 845.9) * 0.889 - (drive.car.z - 1703.3) * 0.457;
    expect(out).toBeLessThan(10);
  });
});

describe('the middle of the village', () => {
  it('draws every mapped building from the photos in its own way', () => {
    for (const { x, z, style } of STYLED) expect(map.blocks.find((b) => isInside(b.outline, x, z))?.style).toBe(style);
  });

  it('has no made-up houses where photos show something else', () => {
    // Mapped houses have seeds from 5000
    const wrong = map.houses.filter((h) => h.seed < 5000 && RESERVED.some((o) => isInside(o, h.x, h.z)));
    expect(wrong).toEqual([]);
  });

  it('follows the real street, with its trees beside the road', () => {
    for (let a = 5; a < STREET_LENGTH; a += 5) {
      const spot = map.roadAt(...onStreet(a, 0))!;
      expect(spot.distance).toBeLessThan(1);
    }
    for (const { x, z, kind } of CENTRE_TREES.filter((t) => TREE_RADIUS[t.kind] > 0)) {
      const spot = map.roadAt(x, z);
      if (spot) expect(spot.distance, kind).toBeGreaterThan(spot.road.half + 1);
      expect(map.inWater(x, z)).toBe(false);
    }
  });

  it('lets a car drive over the crossing into the school yard, on firm ground', () => {
    const drive = new VillageDrive(map);
    const [x, z] = onStreet(CROSSING, 0);
    const [tx, tz] = onStreet(CROSSING, 20);
    Object.assign(drive.car, { x, z, heading: Math.atan2(tx - x, tz - z) });
    let hardest = 0;
    while (Math.hypot(drive.car.x - x, drive.car.z - z) < 18) {
      hardest = Math.max(hardest, drive.step({ ...noControls(), throttle: 0.5 }));
      expect(drive.offRoad).toBe(false);
    }
    expect(hardest).toBe(0);
  });
});

describe('free driving', () => {
  it('starts on a main road and picks up speed on it', () => {
    const drive = new VillageDrive(map);
    expect(drive.road!.road.kind).toBe('main');
    expect(drive.road!.distance).toBeLessThan(ROAD_HALF_WIDTH.main);
    for (let i = 0; i < 2 / STEP; i++) drive.step(go);
    expect(Math.hypot(drive.car.vx, drive.car.vz)).toBeGreaterThan(15);
    expect(drive.offRoad).toBe(false);
  });

  it('stops at houses at any speed', () => {
    for (const house of map.houses.filter((_, i) => i % 40 === 0)) {
      const drive = new VillageDrive(map);
      const [sin, cos] = [Math.sin(house.angle), Math.cos(house.angle)];
      const far = house.depth / 2 + 2.6;
      Object.assign(drive.car, { x: house.x + sin * far, z: house.z + cos * far, heading: house.angle + Math.PI, vx: -sin * 60, vz: -cos * 60 });
      let impact = 0;
      for (let i = 0; i < 1 / STEP; i++) {
        impact = Math.max(impact, drive.step(go));
        const [dx, dz] = [drive.car.x - house.x, drive.car.z - house.z];
        const across = Math.abs(dx * cos - dz * sin);
        const along = Math.abs(dx * sin + dz * cos);
        expect(across > house.width / 2 || along > house.depth / 2).toBe(true);
      }
      expect(impact).toBeGreaterThan(10);
    }
  });

  it('comes back to a road from a pond', () => {
    const drive = new VillageDrive(map);
    const events: string[] = [];
    drive.onEvent = (e) => events.push(e);
    const pond = map.water.find((p) => map.inWater(p.reduce((s, v, i) => s + (i % 2 ? 0 : v), 0) / (p.length / 2), p.reduce((s, v, i) => s + (i % 2 ? v : 0), 0) / (p.length / 2)))!;
    const n = pond.length / 2;
    Object.assign(drive.car, { x: pond.reduce((s, v, i) => s + (i % 2 ? 0 : v), 0) / n, z: pond.reduce((s, v, i) => s + (i % 2 ? v : 0), 0) / n });
    for (let i = 0; i < 2 / STEP; i++) drive.step(noControls());
    expect(events).toEqual(['splash', 'back']);
    expect(drive.offRoad).toBe(false);
    expect(drive.car.y).toBe(0);
  });

  it('cannot leave the map', () => {
    for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
      const drive = new VillageDrive(map);
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      Object.assign(drive.car, { x: sin * (map.half.x - 30), z: cos * (map.half.z - 30), heading, vx: sin * 60, vz: cos * 60 });
      for (let i = 0; i < 3 / STEP; i++) drive.step(go);
      expect(Math.abs(drive.car.x)).toBeLessThan(map.half.x);
      expect(Math.abs(drive.car.z)).toBeLessThan(map.half.z);
    }
  });
});
