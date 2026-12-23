import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, IcosahedronGeometry, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry,
  type Scene, type Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DEFAULT_LOOK, sameLook, type CarLook } from '../config/garage';
import { toCss } from '../config/players';
import { clamp } from '../core/math';
import { localVelocity, type CarState, type Controls } from '../physics/carPhysics';
import { noDamage, type Damage } from '../physics/damage';
import { CarView, type CarPose, type Ground } from './CarView';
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
  private readonly sparks = createSparks();
  private readonly paintwork = new Set<MeshStandardMaterial>();
  private look = DEFAULT_LOOK;
  private ghost = false;
  private damage = noDamage();

  constructor(scene: Scene, path: Ground, night: boolean, private color: number) {
    this.view = new CarView(scene, path, color);
    this.tyres = new TyreEffects(scene);
    this.smoke = new EngineSmoke(scene);
    this.fitOut();
    this.beams.visible = night;
    this.setName(null);
  }

  /** Everything around the car hangs on the car itself. */
  private fitOut(): void {
    this.paintwork.clear();
    this.root.traverse((o) => o instanceof Mesh && o.material instanceof MeshStandardMaterial && this.paintwork.add(o.material));
    this.root.add(this.tag.sprite, this.bubble, this.beams, this.sparks);
  }

  setLook(look: CarLook, color: number): void {
    if (sameLook(look, this.look) && color === this.color) return;
    this.look = look;
    this.color = color;
    // Taken off first, because they are used again
    this.root.remove(this.tag.sprite, this.bubble, this.beams, this.sparks);
    this.view.setLook(look, color);
    this.fitOut();
    this.ghost = false;
    this.damage = noDamage();
  }

  get root() {
    return this.view.model.root;
  }

  get pose(): CarPose {
    return this.view.pose;
  }

  /** Moves the car to another map. */
  setTrack(path: Ground, night: boolean): void {
    this.view.setPath(path);
    this.beams.visible = night;
    this.clear();
  }

  setName(name: string | null): void {
    this.tag.sprite.visible = name !== null;
    if (name !== null) this.tag.setName(name, toCss(this.color));
  }

  show(): void {
    this.root.visible = true;
  }

  private setGhost(on: boolean): void {
    if (on === this.ghost) return;
    this.ghost = on;
    for (const material of this.paintwork) {
      material.transparent = on;
      material.opacity = on ? 0.38 : 1;
      material.needsUpdate = true;
    }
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
    this.setGhost(current.ghost > 0);
    this.sparks.visible = current.emp > 0;
    if (current.emp > 0) moveSparks(this.sparks);
    const { forward, right } = localVelocity(current);
    const sliding = Math.hypot(forward, right) < 4 || frame.offRoad || current.air || this.pose.loop !== null || current.upY < 0.95 ? 0 : clamp((Math.abs(right) - 3.4) / 5, 0, 1);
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

const BOLTS = 7;
const BOLT_POINTS = 5;

/** Small lightning bolts around a car hit by an EMP. */
function createSparks(): LineSegments {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(BOLTS * (BOLT_POINTS - 1) * 6), 3).setUsage(DynamicDrawUsage));
  const lines = new LineSegments(geometry, new LineBasicMaterial({ color: 0x9be4ff, toneMapped: false }));
  lines.frustumCulled = false;
  lines.visible = false;
  return lines;
}

function moveSparks({ geometry }: LineSegments): void {
  const position = geometry.getAttribute('position');
  const jump = (size: number) => (Math.random() - 0.5) * size;
  let i = 0;
  for (let bolt = 0; bolt < BOLTS; bolt++) {
    let from = [jump(2.2), 0.4 + Math.random() * 1.1, jump(4.4)];
    for (let k = 1; k < BOLT_POINTS; k++) {
      const to = [from[0] + jump(0.9), from[1] + jump(0.7), from[2] + jump(0.9)];
      position.setXYZ(i++, from[0], from[1], from[2]);
      position.setXYZ(i++, to[0], to[1], to[2]);
      from = to;
    }
  }
  position.needsUpdate = true;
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
