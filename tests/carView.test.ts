import { Scene } from 'three';
import { describe, expect, it } from 'vitest';
import { pineRidge } from '../src/config/track';
import { noControls } from '../src/physics/carPhysics';
import { noDamage } from '../src/physics/damage';
import { CarSimulation } from '../src/race/Simulation';
import { TrackPath } from '../src/tracks/TrackPath';
import { CarView } from '../src/vehicles/CarView';

const path = new TrackPath(pineRidge);

describe('loose parts', () => {
  it('fall off once, land on the ground, and return only after a repair', () => {
    const view = new CarView(new Scene(), path);
    const { car, projection } = new CarSimulation(path);
    const wing = view.model.parts.find((p) => p.name === 'wing')!.object;
    view.update(car, car, 0, projection.index, noControls(), 0.01);

    view.setDamage({ ...noDamage(), rear: 0.3 }, car);
    expect(wing.visible).toBe(true);
    view.setDamage({ ...noDamage(), rear: 0.7 }, car);
    view.setDamage({ ...noDamage(), rear: 0.8 }, car);
    expect(wing.visible).toBe(false);
    expect(view.debris.pieces).toHaveLength(1);

    for (let i = 0; i < 600; i++) view.debris.update(1 / 60);
    const [piece] = view.debris.pieces;
    expect(piece.resting).toBe(true);
    expect(Math.abs(piece.object.position.y - path.project(piece.object.position.x, piece.object.position.z).height)).toBeLessThan(0.6);

    view.setDamage({ ...noDamage(), rear: 0.3 }, car);
    expect(wing.visible).toBe(false);
    view.setDamage(noDamage(), car);
    expect(wing.visible).toBe(true);
  });
});
