import { describe, expect, it } from 'vitest';
import { carConfig } from '../src/config/car';
import { createCarState, localVelocity, noControls, stepCar, type Controls } from '../src/physics/carPhysics';

const DT = 1 / 120;

function drive(seconds: number, controls: Partial<Controls>, car = createCarState(0, 0, 0, carConfig)) {
  let maxSlip = 0;
  for (let t = 0; t < seconds; t += DT) {
    stepCar(car, { ...noControls(), ...controls }, carConfig, false, DT);
    const v = localVelocity(car);
    if (v.forward > 5) maxSlip = Math.max(maxSlip, Math.atan2(Math.abs(v.right), v.forward));
  }
  return { car, maxSlip };
}

describe('car handling', () => {
  it('accelerates in a straight line and respects top speed', () => {
    const { car } = drive(30, { throttle: 1 });
    expect(car.x).toBeCloseTo(0);
    expect(localVelocity(car).forward).toBeGreaterThan(carConfig.topSpeed * 0.95);
    expect(localVelocity(car).forward).toBeLessThanOrEqual(carConfig.topSpeed);
  });

  it('turns right when steering right', () => {
    const { car } = drive(2, { throttle: 1, steer: 1 });
    expect(car.x).toBeLessThan(0); // facing +Z, right is -X
  });

  it('brakes to a stop, then reverses', () => {
    const { car } = drive(3, { throttle: 1 });
    drive(1.5, { brake: 1 }, car);
    drive(1, { brake: 1 }, car);
    expect(localVelocity(car).forward).toBeLessThan(-3);
  });

  it('slides a little in normal corners and more with the handbrake', () => {
    const fast = () => drive(5, { throttle: 1 }).car;
    const normal = drive(1.5, { throttle: 1, steer: 1 }, fast()).maxSlip;
    const drift = drive(1.5, { throttle: 1, steer: 1, handbrake: true }, fast()).maxSlip;
    expect(normal).toBeLessThan(0.15);
    expect(drift).toBeGreaterThan(normal * 2);
    expect(drift).toBeLessThan(0.7);
  });
});
