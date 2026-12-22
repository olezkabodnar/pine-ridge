import { describe, expect, it } from 'vitest';
import { carConfig } from '../src/config/car';
import { createCarState, localVelocity, noControls, stepCar, type CarState, type Controls } from '../src/physics/carPhysics';

const DT = 1 / 120;
const newCar = () => createCarState(0, 0, 0, carConfig);
function drive(car: CarState, seconds: number, controls: Partial<Controls>) {
  for (let i = 0; i < seconds / DT; i++) stepCar(car, { ...noControls(), ...controls }, carConfig, false, DT);
  return car;
}
const speed = (car: CarState) => localVelocity(car).forward;

describe('nitro', () => {
  it('accelerates harder', () => {
    const normal = speed(drive(newCar(), 2, { throttle: 1 }));
    expect(speed(drive(newCar(), 2, { throttle: 1, nitro: true }))).toBeGreaterThan(normal * 1.3);
  });

  it('goes beyond normal top speed, then settles back', () => {
    const car = drive(newCar(), 20, { throttle: 1 });
    drive(car, 2, { throttle: 1, nitro: true });
    expect(speed(car)).toBeGreaterThan(carConfig.topSpeed + 4);
    expect(speed(car)).toBeLessThan(carConfig.topSpeed + carConfig.nitro.extraTopSpeed);
    drive(car, 10, { throttle: 1 });
    expect(speed(car)).toBeLessThan(carConfig.topSpeed + 0.5);
  });

  it('runs out and does not splutter while the key stays held', () => {
    const car = newCar();
    let starts = 0;
    let was = false;
    for (let i = 0; i < 6 / DT; i++) {
      stepCar(car, { ...noControls(), throttle: 1, nitro: true }, carConfig, false, DT);
      if (car.nitroActive && !was) starts++;
      was = car.nitroActive;
    }
    expect(starts).toBe(1);
    expect(car.nitroActive).toBe(false);
  });

  it('needs the throttle', () => {
    const car = drive(newCar(), 1, { nitro: true });
    expect(car.nitro).toBe(1);
    expect(car.nitroActive).toBe(false);
  });

  it('refills faster while drifting', () => {
    const empty = () => Object.assign(drive(newCar(), 5, { throttle: 1 }), { nitro: 0 });
    const cruising = drive(empty(), 1.5, { throttle: 1 }).nitro;
    const drifting = drive(empty(), 1.5, { throttle: 1, steer: 1, handbrake: true }).nitro;
    expect(cruising).toBeGreaterThan(0);
    expect(drifting).toBeGreaterThan(cruising * 2);
  });
});
