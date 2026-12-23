import { Vector3, type PerspectiveCamera } from 'three';
import { arena } from '../config/arena';
import { angleDelta, clamp, damp } from '../core/math';
import type { CarState } from '../physics/carPhysics';
import type { CarPose } from '../vehicles/CarView';
import type { Ball } from './ball';

/** Follows the car, and can keep the ball in view. */
export class ArenaCamera {
  ballCam = true;
  private angle = 0;
  /** Look direction above the horizon. */
  private rise = 0;
  private height = 0;
  private boost = 0;
  private shake = 0;
  private readonly target = new Vector3();
  private readonly spot = new Vector3();

  constructor(private readonly camera: PerspectiveCamera) {}

  snap(car: CarState): void {
    this.angle = car.heading;
    this.rise = this.shake = this.boost = 0;
    this.height = car.y;
  }

  hit(impact: number): void {
    this.shake = Math.min(0.5, this.shake + impact * 0.012);
  }

  follow(pose: CarPose, car: CarState, ball: Ball, dt: number): void {
    const [dx, dz] = [ball.x - pose.x, ball.z - pose.z];
    const distance = Math.hypot(dx, dz);
    const speed = Math.hypot(car.vx, car.vz);
    const forward = car.vx * Math.sin(car.heading) + car.vz * Math.cos(car.heading);
    const travel = forward > 6 ? angleDelta(pose.heading, Math.atan2(car.vx, car.vz)) * 0.5 : 0;
    const wanted = this.ballCam ? Math.atan2(dx, dz) : pose.heading + travel;
    // Turn slowly while the ball is on top of the car, where its direction jumps about
    const rate = this.ballCam ? 8 * clamp((distance - 1) / 6, 0.1, 1) : 7;
    this.angle += angleDelta(this.angle, wanted) * damp(rate, dt);
    // Limited, so the car stays in view under a high ball
    const rise = this.ballCam ? clamp(Math.atan2(ball.y - pose.y - 2.6, Math.max(distance, 6)), -0.2, 0.46) : 0;
    this.rise += (rise - this.rise) * damp(6, dt);
    this.height += (pose.y - this.height) * damp(14, dt);
    this.boost += ((car.nitroActive ? 1 : 0) - this.boost) * damp(5, dt);
    this.shake *= Math.exp(-7 * dt);

    const [sin, cos] = [Math.sin(this.angle), Math.cos(this.angle)];
    const back = 9.2 + this.boost;
    const wobble = () => (Math.random() - 0.5) * this.shake;
    this.camera.position.set(
      pose.x - sin * back + wobble(),
      Math.max(0.7, this.height + 3.9 - this.rise * 6) + wobble(),
      pose.z - cos * back + wobble(),
    );
    this.target.set(pose.x + sin * 8, this.height + 1.6 + Math.tan(this.rise) * 14, pose.z + cos * 8);
    this.camera.lookAt(this.target);
    this.setFov(66 + clamp(speed / 50, 0, 1) * 8 + this.boost * 5);
  }

  /** Watches the ball from the side of the pitch, near the goal at `end` (-1 or 1). */
  replay(ball: Ball, end: number, side: number, first: boolean, dt: number): void {
    this.camera.position.set(side * 27, 7.5, end * (arena.halfLength - 25));
    const distance = this.camera.position.distanceTo(this.spot.set(ball.x, ball.y, ball.z));
    if (first) this.target.copy(this.spot);
    else this.target.lerp(this.spot, damp(18, dt));
    this.camera.lookAt(this.target);
    // Zoom in on far-away balls
    this.setFov(clamp((2 * Math.atan(11 / distance) * 180) / Math.PI, 30, 66));
  }

  /** For the title screen and the lobby. */
  showcase(time: number): void {
    const angle = time * 0.07 + 2.4;
    this.camera.position.set(Math.sin(angle) * 34, 9, Math.cos(angle) * 44);
    this.target.set(0, 4, 0);
    this.camera.lookAt(this.target);
    this.setFov(58);
  }

  private setFov(fov: number): void {
    if (Math.abs(this.camera.fov - fov) < 0.01) return;
    this.camera.fov = fov;
    this.camera.updateProjectionMatrix();
  }
}
