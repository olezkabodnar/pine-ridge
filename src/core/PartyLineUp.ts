import { Group, Vector3, type PerspectiveCamera, type Scene, type Sprite } from 'three';
import type { CarLook } from '../config/garage';
import { toCss } from '../config/players';
import { CarSimulation, gridPlace } from '../race/Simulation';
import type { TrackPath } from '../tracks/TrackPath';
import { createCarModel, disposeCarModel, type CarModel } from '../vehicles/carModel';
import { createNameTag } from '../vehicles/nameTag';

export interface PartyMember {
  id: string;
  look: CarLook;
  color: number;
  /** Shown above the car. Null for no name. */
  name: string | null;
}

export interface Place { x: number; y: number; z: number; heading: number }

interface ParkedCar {
  key: string;
  model: CarModel;
  tag: Sprite;
  place: Place;
  /** Metres it still has to roll forward to its place. */
  toGo: number;
}

const ROLL_IN = 16;

/** The cars of everyone in the party, standing on the starting grid behind the menu. The player's own car is in front. */
export class PartyLineUp {
  private readonly group = new Group();
  private readonly cars = new Map<string, ParkedCar>();
  private readonly target = new Vector3();
  private readonly still = window.matchMedia('(prefers-reduced-motion: reduce)');
  private lead: Place = { x: 0, y: 0, z: 0, heading: 0 };
  private time = 0;

  constructor(scene: Scene) {
    this.group.visible = false;
    scene.add(this.group);
  }

  set visible(on: boolean) {
    this.group.visible = on;
  }

  /** The cars stand on the grid of a track, or where `where` says. */
  set(members: readonly PartyMember[], where: TrackPath | ((i: number) => Place)): void {
    for (const [id, car] of this.cars) if (!members.some((m) => m.id === id)) this.remove(id, car);
    const wasEmpty = this.cars.size === 0;
    members.forEach(({ id, look, color, name }, i) => {
      const place = typeof where === 'function' ? where(i) : onGrid(where, i);
      if (i === 0) this.lead = place;
      const key = JSON.stringify([look, color, name]);
      const old = this.cars.get(id);
      if (old?.key === key) {
        old.place = place;
        return;
      }
      if (old) this.remove(id, old);
      const model = createCarModel(color, look);
      const tag = createNameTag();
      tag.sprite.visible = name !== null;
      if (name !== null) tag.setName(name, toCss(color));
      model.root.add(tag.sprite);
      this.group.add(model.root);
      // Only somebody new drives up. A changed car is just swapped.
      this.cars.set(id, { key, model, tag: tag.sprite, place, toGo: old || wasEmpty || this.still.matches ? 0 : ROLL_IN });
    });
  }

  /** Places the cars, and the camera in front of them. */
  update(camera: PerspectiveCamera, dt: number): void {
    for (const car of this.cars.values()) {
      car.toGo = car.toGo < 0.01 ? 0 : car.toGo * Math.exp(-3.2 * dt);
      const { x, y, z, heading } = car.place;
      car.model.root.position.set(x - Math.sin(heading) * car.toGo, y, z - Math.cos(heading) * car.toGo);
      car.model.root.rotation.y = heading;
    }
    if (!this.still.matches) this.time += dt;
    const { x, y, z, heading } = this.lead;
    // Ahead of the front car and to its side, so the others are seen behind it
    const angle = heading + 0.45 + Math.sin(this.time * 0.18) * 0.07;
    camera.up.set(0, 1, 0);
    camera.position.set(x + Math.sin(angle) * 8.6, y + 1.9, z + Math.cos(angle) * 8.6);
    // Looks a little to the left, so the car stands between the title and the party
    const aside = 1.1;
    camera.lookAt(this.target.set(x - Math.cos(angle) * aside, y + 0.9, z + Math.sin(angle) * aside));
    if (camera.fov !== 44) {
      camera.fov = 44;
      camera.updateProjectionMatrix();
    }
  }

  private remove(id: string, { model, tag }: ParkedCar): void {
    this.group.remove(model.root);
    tag.material.map?.dispose();
    tag.material.dispose();
    model.root.remove(tag);
    disposeCarModel(model);
    this.cars.delete(id);
  }
}

function onGrid(path: TrackPath, i: number): Place {
  const { car, projection } = new CarSimulation(path, gridPlace(i));
  return { x: car.x, y: projection.height, z: car.z, heading: car.heading };
}

/** On the pitch of Car Soccer. */
export function onPitch(i: number): Place {
  const { behind, right } = gridPlace(i);
  return { x: 10.8 - right, y: 0, z: 20 - behind, heading: 0 };
}
