import { describe, expect, it } from 'vitest';
import { carConfig } from '../src/config/car';
import { bumpCars } from '../src/physics/carContact';
import { createCarState, noControls, stepCar } from '../src/physics/carPhysics';
import { noDamage } from '../src/physics/damage';
import { packSnapshot, unpackSnapshot } from '../src/net/protocol';
import { RemoteCar } from '../src/net/RemoteCar';

const newCar = (x = 0, z = 0, heading = 0) => createCarState(x, z, heading, carConfig);
const snapshot = (time: number, car = newCar()) => ({
  time, car: { ...car }, controls: { braking: false, handbrake: false }, offRoad: false, damage: noDamage(), progress: 0,
});

describe('remote cars', () => {
  it('survive packing for the network', () => {
    const car = Object.assign(newCar(1.25, -3.5, 0.5), { vx: 10, nitroActive: true, shield: 3.2 });
    const out = unpackSnapshot(packSnapshot({ ...snapshot(5, car), controls: { braking: true, handbrake: false } }));
    expect(out.car).toMatchObject({ x: 1.25, z: -3.5, heading: 0.5, vx: 10, nitroActive: true, shield: 1, stun: 0 });
    expect(out.controls).toEqual({ braking: true, handbrake: false });
  });

  it('follow a cornering car closely despite delay, jitter and different clocks', () => {
    const real = newCar();
    const remote = new RemoteCar(newCar());
    const queue: { at: number; packed: number[] }[] = [];
    let worst = 0;
    let biggestStep = 0;
    let last = { x: 0, z: 0 };
    for (let i = 0; i < 120 * 8; i++) {
      const now = (i * 1000) / 120;
      stepCar(real, { ...noControls(), throttle: 1, steer: Math.sin(i / 100) * 0.6 }, carConfig, false, 1 / 120);
      if (i % 6 === 0) queue.push({ at: now + 40 + ((i * 7919) % 25), packed: packSnapshot(snapshot(now + 99999, real)) });
      while (queue.length && queue[0].at <= now) remote.push(unpackSnapshot(queue.shift()!.packed), now);
      const seen = remote.sample(now);
      if (now > 1000) {
        const speed = Math.hypot(real.vx, real.vz);
        // The one-way delay cannot be known, so the car may trail by that much.
        worst = Math.max(worst, Math.hypot(seen.x - real.x, seen.z - real.z) - speed * 0.045);
        biggestStep = Math.max(biggestStep, Math.hypot(seen.x - last.x, seen.z - last.z) - speed / 120);
      }
      last = seen;
    }
    expect(worst).toBeLessThan(1);
    expect(biggestStep).toBeLessThan(0.15);
  });

  it('stop being guessed soon after updates end', () => {
    const remote = new RemoteCar(newCar());
    remote.push(snapshot(0, Object.assign(newCar(), { vz: 50 })), 0);
    expect(remote.sample(10_000).z).toBeCloseTo(20);
    expect(remote.isStale(10_000)).toBe(true);
  });
});

describe('bumping', () => {
  it('ignores distant cars', () => {
    const car = newCar();
    expect(bumpCars(car, newCar(3))).toBe(0);
    expect(car.x).toBe(0);
  });

  it('pushes overlapping cars apart until clear', () => {
    const a = newCar(0);
    const b = newCar(1.2);
    for (let i = 0; i < 60; i++) {
      const before = { ...a };
      bumpCars(a, b);
      bumpCars(b, before);
    }
    expect(b.x - a.x).toBeGreaterThan(1.95);
  });

  it('slows a car that rams another from behind', () => {
    const car = Object.assign(newCar(0, 0), { vz: 40 });
    expect(bumpCars(car, Object.assign(newCar(0.01, 4.1), { vz: 20 }))).toBeGreaterThan(15);
    expect(car.vz).toBeLessThan(32);
    expect(car.vz).toBeGreaterThan(20);
  });
});
