import {
  AdditiveBlending, BufferAttribute, Color, DoubleSide, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  type Scene, type Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
  private readonly beams = createBeams();
  private damage = noDamage();

  constructor(scene: Scene, path: TrackPath, night: boolean, private readonly slot: number) {
    this.view = new CarView(scene, path, PLAYER_COLORS[slot]);
    this.tyres = new TyreEffects(scene);
    this.smoke = new EngineSmoke(scene);
    this.root.add(this.tag.sprite, this.bubble, this.beams);
    this.beams.visible = night;
    this.setName(null);
  }

  get root() {
    return this.view.model.root;
  }

  get pose(): CarPose {
    return this.view.pose;
  }

  /** Moves the car to another map. */
  setTrack(path: TrackPath, night: boolean): void {
    this.view.setPath(path);
    this.beams.visible = night;
    this.clear();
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

/** Light from the headlights on the road, brightest close to the car. */
function createBeams(): Mesh {
  const [near, far] = [2.3, 17];
  const pools = [-1, 1].map((side) => {
    const pool = new PlaneGeometry(1, 1, 6, 6);
    const position = pool.getAttribute('position');
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) {
      const across = position.getX(i) * 2;
      const along = position.getY(i) + 0.5;
      position.setXYZ(i, side * (0.6 + along * 0.9) + across * (0.45 + along * 2.6), 0.06, near + along * (far - near));
      new Color(0xffe9bd).multiplyScalar(0.34 * (1 - across * across) * (1 - along) ** 1.3).toArray(colors, i * 3);
    }
    pool.setAttribute('color', new BufferAttribute(colors, 3));
    return pool;
  });
  const material = new MeshBasicMaterial({
    vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16,
  });
  return new Mesh(mergeGeometries(pools), material);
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
