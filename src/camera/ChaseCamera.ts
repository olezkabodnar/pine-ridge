import { Vector3, type PerspectiveCamera } from 'three';
import { angleDelta, clamp, damp, lerp } from '../core/math';
import type { CarState } from '../physics/carPhysics';
import type { CarPose } from '../vehicles/CarView';

/** Follows behind the car, and circles it on the title screen. */
export class ChaseCamera {
  private angle = 0;
  private height = 0;
  private shake = 0;
  private boost = 0;
  private orbit = 2.5;
  private readonly target = new Vector3();

  constructor(private readonly camera: PerspectiveCamera) {}

  /** Jumps straight to its place behind the car. */
  snap(pose: CarPose): void {
    this.angle = pose.heading;
    this.height = pose.y;
    this.shake = 0;
    this.boost = 0;
  }

  hit(impact: number): void {
    this.shake = Math.min(0.5, this.shake + impact * 0.03);
  }

  follow(pose: CarPose, car: CarState, dt: number): void {
    const speed = Math.hypot(car.vx, car.vz);
    const movingForward = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading) > 4;
    // Look partly along the direction of travel, so slides are visible.
    const travel = movingForward ? angleDelta(pose.heading, Math.atan2(car.vx, car.vz)) : 0;
    this.angle += angleDelta(this.angle, pose.heading + travel * 0.6) * damp(6.5, dt);
    this.height += (pose.y - this.height) * damp(12, dt);
    this.shake *= Math.exp(-7 * dt);

    const pace = clamp(speed / 60, 0, 1);
    this.boost += ((car.nitroActive ? 1 : 0) - this.boost) * damp(5, dt);
    const distance = lerp(5.6, 6.8, pace) + this.boost * 0.5;
    const wobble = () => (Math.random() - 0.5) * this.shake;
    const sin = Math.sin(this.angle);
    const cos = Math.cos(this.angle);
    this.camera.position.set(
      pose.x - sin * distance + wobble(),
      this.height + lerp(2.35, 2.1, pace) + wobble(),
      pose.z - cos * distance + wobble(),
    );
    this.target.set(pose.x + sin * 4, pose.y + 1.05, pose.z + cos * 4);
    this.camera.lookAt(this.target);
    this.setFov(lerp(58, 76, pace * pace) + this.boost * 9);
  }

  showcase(pose: CarPose, dt: number): void {
    this.orbit += dt * 0.16;
    this.camera.position.set(pose.x + Math.sin(this.orbit) * 6.4, pose.y + 1.7, pose.z + Math.cos(this.orbit) * 6.4);
    this.target.set(pose.x, pose.y + 0.75, pose.z);
    this.camera.lookAt(this.target);
    this.setFov(46);
  }

  private setFov(fov: number): void {
    if (Math.abs(this.camera.fov - fov) < 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }
}
