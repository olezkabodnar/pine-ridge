import { describe, expect, it } from 'vitest';
import { stuntConfig } from '../src/config/stunts';
import { volcanoBay } from '../src/config/track';
import { localVelocity, noControls } from '../src/physics/carPhysics';
import { CarSimulation, STEP, type StuntEvent } from '../src/race/Simulation';
import { LOOP_TOP } from '../src/tracks/loop';
import { TrackPath } from '../src/tracks/TrackPath';

const path = new TrackPath(volcanoBay);
const stunts = volcanoBay.stunts!;

/** A car at a place on the track, driving along it. */
function carAt(distance: number, side: number, speed: number) {
  const sim = new CarSimulation(path);
  const p = path.pointAt(distance, side);
  Object.assign(sim.car, { x: p.x, z: p.z, heading: Math.atan2(p.tx, p.tz), vx: p.tx * speed, vz: p.tz * speed });
  sim.projection = path.project(p.x, p.z);
  const events: StuntEvent[] = [];
  sim.onStunt = (e) => events.push(e);
  const run = (seconds: number, throttle = 1) => {
    for (let t = 0; t < seconds; t += STEP) sim.step({ ...noControls(), throttle });
  };
  return { sim, events, run };
}

describe('boost pads', () => {
  const { at } = stunts.boosts[0];

  it('push the car', () => {
    const on = carAt(at - 12, 0, 30);
    const beside = carAt(at - 12, 5.5, 30);
    on.run(0.7);
    beside.run(0.7);
    expect(on.events).toEqual(['boost']);
    expect(beside.events).toEqual([]);
    expect(localVelocity(on.sim.car).forward).toBeGreaterThan(localVelocity(beside.sim.car).forward + 8);
  });

  it('do not go past their top speed', () => {
    const { sim, run } = carAt(at - 12, 0, 71);
    run(0.3);
    expect(localVelocity(sim.car).forward).toBeLessThan(stuntConfig.boost.topSpeed + 1);
  });
});

describe('jumps', () => {
  it.each(path.gaps)('over $over: a fast car makes it', ({ from, to }) => {
    const { sim, events, run } = carAt(from - 40, 0, 50);
    let highest = 0;
    for (let i = 0; i < 40; i++) {
      run(0.1);
      highest = Math.max(highest, sim.car.y);
    }
    expect(events.filter((e) => e !== 'boost')).toEqual(['jump', 'land']);
    expect(highest).toBeGreaterThan(1.5);
    expect(sim.projection.distance).toBeGreaterThan(to);
    expect(sim.car.y).toBe(0);
  });

  it.each(path.gaps)('over $over: a slow car falls in and goes on behind the gap', ({ from, to, over }) => {
    const { sim, events, run } = carAt(from - 6, 0, 12);
    run(1.4, 0);
    expect(events).toEqual(['jump', over]);
    expect(sim.sunkFor).toBeGreaterThan(0);
    run(stuntConfig.jump.sunk + 0.1, 0);
    expect(sim.sunkFor).toBe(0);
    expect(sim.projection.distance).toBeGreaterThan(to);
    expect(sim.projection.distance).toBeLessThan(to + 20);
    expect(sim.car).toMatchObject({ y: 0, air: false });
    expect(localVelocity(sim.car).forward).toBeGreaterThan(5);
  });

  it('driving off the end the wrong way round falls in too', () => {
    const { from, to, over } = path.gaps[0];
    const { sim, events, run } = carAt(to + 4, 0, -8);
    run(1.8, 0);
    expect(sim.projection.distance).toBeGreaterThan(from);
    expect(events).toContain(over);
  });
});

describe('the loop', () => {
  const { from, to, shape } = path.loop!;

  it('is drawn without breaks and joins the road', () => {
    const at = (d: number) => path.pointAt(d, 3);
    for (const [along, d] of [[0, from], [to - from, to]]) {
      const p = shape.point(along, 3);
      expect(Math.hypot(p.x - at(d).x, p.y - at(d).y, p.z - at(d).z)).toBeLessThan(0.5);
    }
    let last = shape.point(0, 0);
    let highest = 0;
    for (let a = 0.1; a <= to - from; a += 0.1) {
      const p = shape.point(a, 0);
      expect(Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z)).toBeLessThan(0.6);
      highest = Math.max(highest, p.y);
      last = p;
    }
    expect(highest).toBeCloseTo(LOOP_TOP + path.at(Math.round(from / path.spacing)).y, 0);
    expect(highest).toBeGreaterThan(20);
  });

  it('has the way up beside the way down', () => {
    const base = path.at(Math.round(from / path.spacing));
    const edge = (a: number, side: number) => {
      const p = shape.point(a, side);
      const [dx, dz] = [p.x - base.x, p.z - base.z];
      return { y: p.y - base.y, along: dx * base.tx + dz * base.tz, across: dx * base.rx + dz * base.rz };
    };
    const half = (to - from) / 2;
    const wall = stuntConfig.loop.wall;
    let pairs = 0;
    for (let a = 8; a < half; a += 0.1) {
      for (let b = half; b < half * 2 - 8; b += 0.1) {
        const [up, down] = [edge(a, wall), edge(b, -wall)];
        if (Math.abs(up.along - down.along) > 0.3 || Math.abs(up.y - down.y) > 1.8) continue;
        // At the very top the two are the same piece of road
        if (up.y > LOOP_TOP * 0.85) continue;
        pairs++;
        expect(up.across).toBeLessThan(down.across);
      }
    }
    expect(pairs).toBeGreaterThan(10);
  });

  it('turns the car upside down at the top', () => {
    const { up } = shape.frame((to - from) / 2, 0);
    expect(up.y).toBeLessThan(-0.95);
  });

  it('takes as long as its real length', () => {
    const { sim, run } = carAt(from + 1, 0, 40);
    run(1, 0);
    expect(sim.projection.distance).toBeLessThan(from + 1 + 41 / shape.stretch);
  });

  it('slows a car on the way up and speeds it up on the way down', () => {
    const { sim, run } = carAt(from + 1, 0, 50);
    const speeds: [number, number][] = [];
    while (path.inLoop(sim.projection.distance)) {
      run(STEP / 2, 0);
      speeds.push([sim.projection.distance, localVelocity(sim.car).forward]);
    }
    const top = speeds.find(([d]) => d > (from + to) / 2)![1];
    expect(top).toBeLessThan(40);
    expect(speeds.at(-1)![1]).toBeGreaterThan(top + 5);
  });

  it('drops a car that is too slow, which then goes on behind it', () => {
    const { sim, events, run } = carAt(from + 1, 0, 34);
    let highest = 0;
    for (let i = 0; i < 600 && !events.includes('fall'); i++) {
      run(STEP / 2, 0);
      if (sim.car.air) highest = Math.max(highest, sim.car.y);
    }
    expect(highest).toBeGreaterThan(8);
    expect(events).toEqual(['fall']);
    run(stuntConfig.loop.downFor + 0.1, 0);
    expect(sim.car).toMatchObject({ y: 0, air: false });
    expect(sim.projection.distance).toBeGreaterThan(to);
  });

  it('lets a car that is far too slow roll back down', () => {
    const { sim, events, run } = carAt(from + 1, 0, 20);
    run(5, 0);
    expect(events).toEqual([]);
    expect(sim.projection.distance).toBeLessThan((from + to) / 2);
    expect(sim.car.air).toBe(false);
  });

  it('can be done from the boost pad at any normal speed', () => {
    for (const speed of [30, 40, 60]) {
      const { sim, events, run } = carAt(74, 0, speed);
      for (let i = 0; i < 80 && sim.projection.distance < to; i++) run(0.1);
      expect(events).toEqual(['boost']);
    }
  });
});

describe('lava bombs', () => {
  const bomb = stunts.bombs[0];

  it('hit a car only at the moment they land', () => {
    const { sim, events, run } = carAt(bomb.at, bomb.side, 0);
    sim.clock = bomb.first - 0.5;
    run(0.4, 0);
    expect(events).toEqual([]);
    run(0.3, 0);
    expect(events).toEqual(['bomb']);
    expect(sim.car.stun).toBeGreaterThan(0);
    expect(sim.damage.front).toBeGreaterThan(0);
  });

  it('are stopped by a shield', () => {
    const { sim, events, run } = carAt(bomb.at, bomb.side, 0);
    sim.clock = bomb.first + bomb.every;
    sim.car.shield = 5;
    run(0.2, 0);
    expect(events).toEqual(['bomb']);
    expect(sim.car).toMatchObject({ shield: 0, stun: 0 });
  });

  it('land on the road', () => {
    for (const { side, at } of stunts.bombs) {
      expect(Math.abs(side)).toBeLessThan(volcanoBay.roadHalfWidth);
      expect(path.gapAt(at)).toBeNull();
    }
  });
});
