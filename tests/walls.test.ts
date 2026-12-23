import { describe, expect, it } from 'vitest';
import { ArenaCar, noArenaControls } from '../src/arena/ArenaCar';
import { createBall, hitBall, stepBall } from '../src/arena/ball';
import { Bot } from '../src/arena/bot';
import { createPads, scoringTeam, surfaceAt } from '../src/arena/geometry';
import { arena, ballConfig, padConfig } from '../src/config/arena';
import { createRandom } from '../src/core/math';
import { packSnapshot, unpackSnapshot } from '../src/net/protocol';
import { localVelocity, type CarState } from '../src/physics/carPhysics';
import { noDamage } from '../src/physics/damage';
import { flatten, forwardOf, rightOf, tilt } from '../src/physics/tilt';

const DT = 1 / 120;
type Drive = Partial<ReturnType<typeof noArenaControls>>;

function carAt(state: Partial<CarState>) {
  const car = new ArenaCar(0, 0);
  Object.assign(car.state, state);
  return car;
}
/** Drives until `done` or the time is up. Returns whether `done` happened. */
function drive(car: ArenaCar, seconds: number, controls: Drive, done: (s: CarState) => boolean = () => false) {
  for (let i = 0; i < seconds / DT; i++) {
    car.step({ ...noArenaControls(), ...controls }, [], DT);
    if (done(car.state)) return true;
  }
  return false;
}
const onWall = (s: CarState) => !s.air && s.upY < 0.01;
const towardsSide = { x: 20, z: 0, heading: Math.PI / 2 };

describe('driving up walls', { timeout: 30_000 }, () => {
  it('rolls up the curve onto the wall without losing much speed', () => {
    const car = carAt({ ...towardsSide, vx: 30 });
    expect(drive(car, 3, { throttle: 1 }, onWall)).toBe(true);
    expect(car.state.x).toBeCloseTo(arena.halfWidth, 1);
    expect(car.state.vy).toBeGreaterThan(22);
    expect(car.state.vx).toBeCloseTo(0, 1);
    expect(forwardOf(car.state).y).toBeCloseTo(1, 2);
  });

  it('gets onto the wall from a standstill next to it', () => {
    expect(drive(carAt({ x: 38, z: 0, heading: Math.PI / 2 }), 4, { throttle: 1 }, onWall)).toBe(true);
  });

  it('shoots off the top, lands on its wheels and stays inside', () => {
    const car = carAt({ ...towardsSide, vx: 34 });
    expect(drive(car, 4, { throttle: 1 }, (s) => s.air && s.y > arena.wallHeight)).toBe(true);
    expect(drive(car, 6, {}, (s) => !s.air && s.upY === 1)).toBe(true);
    expect(car.state.y).toBe(0);
    expect(Math.abs(car.state.x)).toBeLessThan(arena.halfWidth);
  });

  it('can drive along the wall and around a corner', () => {
    // At a shallow angle, because turning needs room
    const heading = 0.6;
    const car = carAt({ x: 30, z: -20, heading, vx: Math.sin(heading) * 30, vz: Math.cos(heading) * 30 });
    expect(drive(car, 3, { throttle: 1 }, onWall)).toBe(true);
    // Turn until it drives level along the wall, then hold its height
    let cornered = false;
    let time = 0;
    for (; time < 3 && !cornered; time += DT) {
      const s = car.state;
      const climb = Math.asin(Math.max(-1, Math.min(1, forwardOf(s).y)));
      const side = Math.sign(rightOf(s).y) || 1;
      const wanted = Math.max(-0.5, Math.min(0.5, (9 - s.y) * 0.1));
      car.step({ ...noArenaControls(), throttle: 1, steer: Math.max(-1, Math.min(1, (wanted - climb) * 2 * side)) }, [], DT);
      expect(s.air).toBe(false);
      cornered = Math.abs(s.upZ) > 0.9;
    }
    expect(cornered).toBe(true);
    expect(car.state.y).toBeGreaterThan(5);
  });

  it('falls off when it is too slow', () => {
    const car = carAt({ x: arena.halfWidth, y: 10, z: 0, upX: -1, upY: 0, heading: 0, vz: 3 });
    drive(car, 0.1, {});
    expect(car.state.air).toBe(true);
    expect(drive(car, 3, {}, (s) => !s.air && s.upY > 0.5)).toBe(true);
  });

  it('jumps away from the wall', () => {
    const car = carAt({ x: arena.halfWidth, y: 9, z: 0, upX: -1, upY: 0, heading: 0, vz: 25 });
    car.step({ ...noArenaControls(), jump: true }, [], DT);
    expect(car.state.air).toBe(true);
    expect(car.state.vx).toBeLessThan(-9);
  });

  it('still drives into the goal on flat ground', () => {
    const car = carAt({ x: 0, z: 50, heading: 0, vz: 30 });
    drive(car, 1.5, { throttle: 1 }, (s) => {
      expect(s.y).toBe(0);
      return false;
    });
    expect(car.state.z).toBeGreaterThan(arena.halfLength + 3);
    expect(car.state.z).toBeLessThan(arena.halfLength + arena.goalDepth);
  });

  it('never leaves the arena or breaks, whatever the driver does', () => {
    const random = createRandom(5);
    let walls = 0;
    for (let run = 0; run < 25; run++) {
      const car = carAt({ x: (random() - 0.5) * 60, z: (random() - 0.5) * 90, heading: random() * 6.3 });
      let c = noArenaControls();
      for (let i = 0; i < 20 / DT; i++) {
        if (i % 40 === 0) c = { throttle: random() < 0.85 ? 1 : 0, brake: random() < 0.1 ? 1 : 0, steer: random() < 0.5 ? 0 : random() * 2 - 1, handbrake: random() < 0.1, nitro: random() < 0.5, jump: random() < 0.15 };
        if (i % 600 === 0) car.state.nitro = 1;
        car.step(c, [], DT);
        const s = car.state;
        if (onWall(s)) walls++;
        const values = [s.x, s.y, s.z, s.vx, s.vy, s.vz, s.heading, s.upX, s.upY, s.upZ];
        if (!values.every(Number.isFinite)) throw new Error('not a number');
        expect(Math.hypot(s.upX, s.upY, s.upZ)).toBeCloseTo(1, 3);
        expect(surfaceAt(s).distance).toBeGreaterThan(-0.7);
        if (Math.abs(s.x) > arena.halfWidth + 0.1 || Math.abs(s.z) > arena.halfLength + arena.goalDepth || s.y > arena.ceiling) throw new Error(`outside at ${s.x}, ${s.y}, ${s.z}`);
      }
    }
    expect(walls).toBeGreaterThan(1000);
  });
});

it('tilt and flatten are each other\'s reverse, and keep lengths', () => {
  const up = { upX: 0.6, upY: 0.48, upZ: -0.64 };
  const v = tilt(up, 3, -4);
  expect(Math.hypot(v.x, v.y, v.z)).toBeCloseTo(5);
  expect(v.x * up.upX + v.y * up.upY + v.z * up.upZ).toBeCloseTo(0);
  expect(flatten(up, v).x).toBeCloseTo(3);
  expect(flatten(up, v).z).toBeCloseTo(-4);
});

it('the ball rolls up the curve and comes back', () => {
  const ball = { ...createBall(), x: 30, vx: 14 };
  let top = 0;
  for (let i = 0; i < 3 / DT; i++) {
    stepBall(ball, DT);
    top = Math.max(top, ball.y);
  }
  expect(top).toBeGreaterThan(4.5);
  expect(ball.x).toBeLessThan(arena.halfWidth - 3);
});

it('a car on the wall hits a ball next to the wall', () => {
  const { state } = carAt({ x: arena.halfWidth, y: 6, z: 0, upX: -1, upY: 0, heading: Math.PI / 2, vy: 20 });
  expect(localVelocity(state).forward).toBeCloseTo(20);
  const ball = { ...createBall(), x: arena.halfWidth - 2.7, y: 10 };
  expect(hitBall(ball, state)).toBeGreaterThan(10);
  expect(ball.vy).toBeGreaterThan(10);
});

it('sends the tilt of a car to the other players', () => {
  const { state } = carAt({ x: 46, y: 8, upX: -0.8, upY: 0, upZ: 0.6, vy: 12, air: true });
  const { car } = unpackSnapshot(packSnapshot({ time: 1, car: state, offRoad: false, damage: noDamage(), progress: 0, controls: { braking: false, handbrake: false } }));
  expect(car).toMatchObject({ upX: -0.8, upZ: 0.6, air: true, vy: 12 });
  expect(car.upY).toBeCloseTo(0, 1);
});

it.each(['easy', 'normal', 'hard'] as const)('%s bots do not get stuck on the curves or walls', { timeout: 30_000 }, (level) => {
  const teams = [0, 0, 0, 1, 1, 1] as const;
  const newCars = () => teams.map((t, i) => new ArenaCar(t, i % 3));
  const bots = teams.map((t) => new Bot(t, level));
  const pads = createPads();
  let cars = newCars();
  let ball = createBall();
  const stoodFor = teams.map(() => 0);
  let longest = 0;
  for (let i = 0; i < 400 / DT; i++) {
    for (const pad of pads) pad.returnsIn = Math.max(0, pad.returnsIn - DT);
    cars.forEach((car, n) => {
      const s = car.state;
      const others = cars.filter((c) => c !== car).map((c) => c.state);
      const mates = cars.filter((c, k) => c !== car && teams[k] === teams[n]).map((c) => c.state);
      car.step(bots[n].think(s, ball, pads, DT, mates), others, DT);
      for (const pad of pads) {
        if (pad.returnsIn > 0 || s.nitro >= 1 || Math.hypot(pad.x - s.x, pad.z - s.z) > padConfig.smallRadius) continue;
        pad.returnsIn = padConfig.smallReturn;
        s.nitro = Math.min(1, s.nitro + padConfig.smallAmount);
      }
      stoodFor[n] = Math.hypot(s.vx, s.vy, s.vz) < 1.5 && s.upY < 0.97 ? stoodFor[n] + DT : 0;
      longest = Math.max(longest, stoodFor[n]);
    });
    stepBall(ball, DT);
    for (const car of cars) hitBall(ball, car.state);
    if (scoringTeam(ball, ballConfig.radius) === null) continue;
    ball = { ...createBall(), x: Math.sin(i) };
    cars = newCars();
  }
  expect(longest).toBeLessThan(3);
});
