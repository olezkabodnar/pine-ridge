import { Matrix4, Quaternion, Vector3, type Scene } from 'three';
import { angleDelta, clamp, damp, lerp } from '../core/math';
import { localVelocity, type CarState, type Controls } from '../physics/carPhysics';
import type { CarLook } from '../config/garage';
import { createCarModel, disposeCarModel, type CarModel } from './carModel';
import { WHEEL_RADIUS } from './carParts';
import type { Damage } from '../physics/damage';
import type { LoopFrame } from '../tracks/loop';
import { Debris } from './Debris';
import { createDents } from './dents';

export interface CarPose {
  x: number;
  y: number;
  z: number;
  heading: number;
  /** Set while the car is on a loop, where `heading` alone does not say which way it points. */
  loop: { forward: Vector3; up: Vector3 } | null;
}

/** What a car drives on: a track, or the flat pitch. */
export interface Ground {
  project(x: number, z: number, near?: number): { height: number; grade: number; tx: number; tz: number; distance?: number; lateral?: number };
  loopFrame?(at: { distance: number; lateral: number }): LoopFrame | null;
}

const FLIP_TIME = 0.5;
const UP = new Vector3(0, 1, 0);

/** Draws one simulated car, with smoothing between simulation steps. */
export class CarView {
  model: CarModel;
  readonly debris: Debris;
  private dent: (damage: Damage) => void;
  readonly pose: CarPose = { x: 0, y: 0, z: 0, heading: 0, loop: null };
  /** Which way the roof points, smoothed. */
  private readonly up = UP.clone();
  private readonly wanted = new Vector3();
  private readonly lean = new Quaternion();
  private readonly basis = new Matrix4();
  /** Turns the car upright again while it falls off a loop. 1 is as it left the road. */
  private tumble = 0;
  private readonly left = new Quaternion();
  private pitch = 0;
  private roll = 0;
  private squat = 0;
  private lastForward = 0;
  /** Extra turn while spinning out of control. */
  private spin = 0;
  /** How far through a flip the car is, from 0 to 1. */
  private flip = 0;

  constructor(private readonly scene: Scene, private path: Ground, color?: number, look?: CarLook) {
    this.model = createCarModel(color, look);
    this.dent = createDents(this.model.body);
    this.model.root.rotation.order = 'YXZ';
    scene.add(this.model.root);
    this.debris = new Debris(scene, path);
  }

  /** Swaps the whole car for one that looks different. */
  setLook(look: CarLook, color: number): void {
    const { visible } = this.model.root;
    disposeCarModel(this.model);
    this.model = createCarModel(color, look);
    this.model.root.visible = visible;
    this.model.root.rotation.order = 'YXZ';
    this.dent = createDents(this.model.body);
    this.scene.add(this.model.root);
  }

  setPath(path: Ground): void {
    this.path = path;
    this.debris.path = path;
  }

  /** Bends the bodywork, drops broken parts, and puts them back once their zone is repaired. */
  setDamage(damage: Damage, car: CarState): void {
    this.dent(damage);
    for (const { object, zone, threshold } of this.model.parts) {
      if (object.visible && damage[zone] >= threshold) {
        this.debris.add(object, car);
        object.visible = false;
      } else if (damage[zone] === 0) object.visible = true;
    }
  }

  /** Moves the pose from the flat road of the simulation to the loop, if the car is on it. */
  private onLoop(ground: ReturnType<Ground['project']>, heading: number): CarPose['loop'] {
    const { distance, lateral } = ground;
    if (distance === undefined || lateral === undefined) return null;
    const frame = this.path.loopFrame?.({ distance, lateral });
    if (!frame) return null;
    const angle = heading - Math.atan2(ground.tx, ground.tz);
    const { position, forward: f, right: r, up } = frame;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    Object.assign(this.pose, position);
    return { forward: new Vector3(f.x * cos - r.x * sin, f.y * cos - r.y * sin, f.z * cos - r.z * sin).normalize(), up: new Vector3(up.x, up.y, up.z) };
  }

  /** `trackIndex` is the nearest track sample, if known. */
  update(
    previous: CarState, current: CarState, blend: number, trackIndex: number | undefined,
    controls: Pick<Controls, 'brake' | 'handbrake'>, dt: number,
  ): void {
    const p = this.pose;
    // Leaving a loop, the two states are not measured the same way
    if (previous.air !== current.air) previous = current;
    p.x = lerp(previous.x, current.x, blend);
    p.z = lerp(previous.z, current.z, blend);
    p.heading = previous.heading + angleDelta(previous.heading, current.heading) * blend;
    const ground = this.path.project(p.x, p.z, trackIndex);
    const lift = lerp(previous.y, current.y, blend);
    p.y = ground.height + lift;

    // Follow the slope of the road
    const sin = Math.sin(p.heading);
    const cos = Math.cos(p.heading);
    const { root, body, wheels } = this.model;
    root.position.set(p.x, p.y, p.z);
    root.rotation.set(
      -Math.atan(ground.grade * (sin * ground.tx + cos * ground.tz)),
      p.heading,
      -Math.atan(ground.grade * (-cos * ground.tx + sin * ground.tz)),
    );

    const wasOn = p.loop !== null;
    p.loop = current.air ? null : this.onLoop(ground, p.heading);
    if (wasOn && current.air) this.tumble = 1;
    else if (!current.air) this.tumble = 0;
    if (this.tumble > 0) {
      this.tumble = Math.max(0, this.tumble - dt / 1.3);
      root.quaternion.slerp(this.left, this.tumble);
    }
    if (p.loop) {
      root.position.set(p.x, p.y, p.z);
      root.quaternion.setFromRotationMatrix(this.basis.makeBasis(new Vector3().crossVectors(p.loop.up, p.loop.forward), p.loop.up, p.loop.forward));
      this.left.copy(root.quaternion);
    }

    if (current.stun > 0 || this.spin > 0) {
      const turns = Math.floor(this.spin / (Math.PI * 2));
      this.spin += 11 * dt;
      // Once the spin is over, stop as soon as the car faces forward again
      if (current.stun <= 0 && Math.floor(this.spin / (Math.PI * 2)) > turns) this.spin = 0;
      root.rotateY(this.spin);
    }

    if (current.air && this.tumble === 0) root.rotation.x -= clamp(current.vy * 0.022, -0.3, 0.45);
    if (current.flip > 0 || this.flip > 0) {
      this.flip += dt / FLIP_TIME;
      if (this.flip < 1) root.rotation.x += this.flip * Math.PI * 2;
      else if (current.flip === 0) this.flip = 0;
    }

    this.up.lerp(this.wanted.set(current.upX, current.upY, current.upZ), damp(22, dt)).normalize();
    if (this.up.y < 0.9999) root.quaternion.premultiply(this.lean.setFromUnitVectors(UP, this.up));

    // Lean on the suspension
    const { forward } = localVelocity(current);
    const accel = dt > 0 ? clamp((forward - this.lastForward) / dt, -25, 15) : 0;
    this.lastForward = forward;
    this.pitch += (-accel * 0.0022 - this.pitch) * damp(9, dt);
    this.roll += (current.yawRate * forward * 0.0026 - this.roll) * damp(9, dt);
    body.rotation.set(this.pitch, 0, this.roll);
    // Pressed into its springs on a loop
    this.squat += ((p.loop ? 0.055 : 0) - this.squat) * damp(7, dt);
    body.position.y = -this.squat + Math.sin(performance.now() * 0.05) * 0.003 * Math.min(1, Math.abs(forward) / 20);

    wheels.forEach(({ steer, spin }, i) => {
      if (i < 2) steer.rotation.y = -current.steer * lerp(0.48, 0.2, clamp(Math.abs(forward) / 50, 0, 1));
      const locked = i >= 2 && controls.handbrake;
      if (!locked) spin.rotation.x += (forward / WHEEL_RADIUS) * dt;
    });
    this.debris.update(dt);
    this.model.setFlames(current.nitroActive ? 0.8 + Math.random() * 0.6 : 0);
    this.model.setBrakeLights((controls.brake > 0 && forward > -0.5) || controls.handbrake);
  }
}
