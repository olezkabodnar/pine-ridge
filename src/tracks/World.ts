import { Group, type InstancedMesh, type Object3D } from 'three';
import type { GraphicsPreset } from '../config/graphics';
import type { TrackConfig } from '../config/track';
import { createScenery, type Scenery } from './scenery';
import { createTerrain } from './terrain';
import { THEMES, type Theme } from './themes';
import { createTrackMesh } from './trackMesh';
import { pathFor } from './paths';
import type { TrackPath } from './TrackPath';

/** Everything that is drawn for one map. */
export class World {
  readonly path: TrackPath;
  readonly theme: Theme;
  readonly group = new Group();
  private readonly scenery: Scenery;
  private readonly casters: Object3D[] = [];
  private readonly scattered: { mesh: InstancedMesh; count: number }[] = [];

  constructor(config: TrackConfig) {
    this.path = pathFor(config);
    this.theme = THEMES[config.theme];
    const terrain = createTerrain(this.path);
    this.scenery = createScenery(this.path, terrain);
    this.group.add(terrain.mesh, createTrackMesh(this.path), this.scenery.group);
    this.group.traverse((object) => {
      if (object.castShadow) this.casters.push(object);
      if (object.userData.scattered) this.scattered.push({ mesh: object as InstancedMesh, count: (object as InstancedMesh).count });
    });
  }

  setGraphics({ scenery, sceneryShadows }: GraphicsPreset): void {
    for (const object of this.casters) object.castShadow = sceneryShadows;
    // They stand in random order, so leaving out the last ones thins them out evenly
    for (const { mesh, count } of this.scattered) mesh.count = Math.ceil(count * scenery);
  }

  update(dt: number, clock: number): void {
    this.scenery.update(dt, clock);
  }

  splash(x: number, z: number, into: 'sharks' | 'lava', y?: number): void {
    this.scenery.splash?.(x, z, into, y);
  }
}
