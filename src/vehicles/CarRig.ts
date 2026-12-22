import { DoubleSide, IcosahedronGeometry, Mesh, MeshStandardMaterial, type Scene, type Vector3 } from 'three';
import { cssColor, PLAYER_COLORS } from '../config/players';
import { clamp } from '../core/math';
import { localVelocity, type CarState, type Controls } from '../physics/carPhysics';
import { noDamage, type Damage } from '../physics/damage';
import type { TrackPath } from '../tracks/TrackPath';
import { CarView, type CarPose } from './CarView';
import { EngineSmoke } from './EngineSmoke';
import { createNameTag } from './nameTag';
import { TyreEffects } from './TyreEffects';

export interface CarFrame {
  previous: CarState;
  current: CarState;
  /** How far between the two states to draw, from 0 to 1. */
  blend: number;
  controls: Pick<Controls, 'handbrake' | 'brake'>;
  damage: Damage;
  offRoad: boolean;
  /** Nearest track sample, if known. */
  trackIndex?: number;
}

/** A car with everything that is drawn around it: damage, smoke, skid marks and name. */
export class CarRig {
  private readonly view: CarView;
  private readonly tyres: TyreEffects;
  private readonly smoke: EngineSmoke;
  private readonly tag = createNameTag();
  private readonly bubble = createShield();
  private damage = noDamage();

  constructor(scene: Scene, path: TrackPath, private readonly slot: number) {
    this.view = new CarView(scene, path, PLAYER_COLORS[slot]);
    this.tyres = new TyreEffects(scene);
    this.smoke = new EngineSmoke(scene);
    this.root.add(this.tag.sprite, this.bubble);
    this.setName(null);
  }

  get root() {
    return this.view.model.root;
  }

  get pose(): CarPose {
    return this.view.pose;
  }

  setName(name: string | null): void {
    this.tag.sprite.visible = name !== null;
    if (name !== null) this.tag.setName(name, cssColor(this.slot));
  }

  show(): void {
    this.root.visible = true;
  }

  hide(): void {
    this.root.visible = false;
    this.clear();
  }

  /** Removes smoke, skid marks and lost parts. */
  clear(): void {
    this.tyres.clear();
    this.smoke.clear();
    this.view.debris.clear();
  }

  /** Returns how much the tyres are sliding, from 0 to 1. */
  update(frame: CarFrame, eye: Vector3, dt: number): number {
    const { current, damage } = frame;
    if (damage !== this.damage) {
      this.damage = damage;
      this.view.setDamage(damage, current);
    }
    this.view.update(frame.previous, current, frame.blend, frame.trackIndex, frame.controls, dt);
    // Blinks when it is about to run out. Other players' shields are only known as on or off.
    const ending = current.shield !== 1 && current.shield < 1.5;
    this.bubble.visible = current.shield > 0 && !(ending && current.shield % 0.3 < 0.12);
    this.bubble.rotation.y += dt * 0.8;
    const { forward, right } = localVelocity(current);
    const sliding = Math.hypot(forward, right) < 4 || frame.offRoad ? 0 : clamp((Math.abs(right) - 3.4) / 5, 0, 1);
    this.tyres.update(this.pose, sliding, eye, dt);
    this.smoke.update(this.pose, current, damage.front, eye, dt);
    return sliding;
  }
}

function createShield(): Mesh {
  const material = new MeshStandardMaterial({
    color: 0x6fc4e6, emissive: 0x2f7f9f, emissiveIntensity: 0.5, transparent: true, opacity: 0.26, flatShading: true,
    depthWrite: false, side: DoubleSide,
  });
  const mesh = new Mesh(new IcosahedronGeometry(2.75, 1), material);
  // Low enough that the mirror looks out over it
  mesh.scale.set(1, 0.6, 1);
  mesh.position.y = 0.5;
  mesh.visible = false;
  return mesh;
}
