import { Vector3, type Scene } from 'three';
import { damageConfig } from '../config/damage';
import { lerp } from '../core/math';
import type { CarState } from '../physics/carPhysics';
import type { CarPose } from './CarView';
import { SmokePool } from './SmokePool';

/** Dark smoke from the bonnet once the front is badly damaged. Thicker with more damage. */
export class EngineSmoke {
  private readonly smoke: SmokePool;
  private timer = 0;

  constructor(scene: Scene) {
    this.smoke = new SmokePool(scene, 60, 0x55555a, 0.32);
  }

  clear(): void {
    this.smoke.clear();
  }

  update(pose: CarPose, car: CarState, frontDamage: number, eye: Vector3, dt: number): void {
    const from = damageConfig.smokeFrom;
    this.timer -= dt;
    if (frontDamage >= from && this.timer <= 0) {
      const amount = (frontDamage - from) / (1 - from);
      this.timer = lerp(0.13, 0.045, amount);
      const spread = () => (Math.random() - 0.5) * 0.7;
      this.smoke.emit(
        new Vector3(
          pose.x + Math.sin(pose.heading) * 1.5 + spread(),
          pose.y + 0.8,
          pose.z + Math.cos(pose.heading) * 1.5 + spread(),
        ),
        // Carried along a little by the car
        new Vector3(car.vx * 0.55 + spread(), 1.5 + Math.random(), car.vz * 0.55 + spread()),
        lerp(0.22, 0.42, amount) * (0.8 + Math.random() * 0.5),
        0.8 + Math.random() * 0.6,
      );
    }
    this.smoke.update(eye, dt);
  }
}
