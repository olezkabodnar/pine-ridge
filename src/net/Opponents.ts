import type { Vector3 } from 'three';
import type { CarState } from '../physics/carPhysics';
import { noDamage, type Damage } from '../physics/damage';
import { CarSimulation, gridPlace } from '../race/Simulation';
import type { TrackPath } from '../tracks/TrackPath';
import type { CarRig } from '../vehicles/CarRig';
import { unpackSnapshot, type PlayerInfo } from './protocol';
import { RemoteCar } from './RemoteCar';

interface Opponent {
  player: PlayerInfo;
  remote: RemoteCar;
  rig: CarRig;
  damage: Damage;
  /** Where the car is this frame. */
  shown: CarState;
}

/** The other players' cars during an online race. */
export class Opponents {
  private readonly cars = new Map<string, Opponent>();

  constructor(public path: TrackPath, private readonly rigFor: (player: PlayerInfo) => CarRig) {}

  /** Puts everyone on the grid for a new race. */
  begin(players: PlayerInfo[]): void {
    this.clear();
    for (const player of players) {
      const start = new CarSimulation(this.path, gridPlace(player.slot)).car;
      const rig = this.rigFor(player);
      rig.setName(player.name);
      rig.show();
      this.cars.set(player.id, { player, rig, remote: new RemoteCar(start), damage: noDamage(), shown: start });
    }
  }

  /** Takes in finish times, and removes cars whose players left. */
  refresh(players: PlayerInfo[]): void {
    for (const [id, car] of this.cars) {
      const player = players.find((p) => p.id === id);
      if (player) car.player = player;
      else {
        car.rig.hide();
        this.cars.delete(id);
      }
    }
  }

  clear(): void {
    this.refresh([]);
  }

  receive(id: string, packed: number[], now: number): void {
    const car = this.cars.get(id);
    if (!car) return;
    const snapshot = unpackSnapshot(packed);
    car.remote.push(snapshot, now);
    const { front, rear, left, right } = snapshot.damage;
    const d = car.damage;
    // Keep the same object while nothing changes, so the bodywork is not rebuilt.
    if (d.front !== front || d.rear !== rear || d.left !== left || d.right !== right) car.damage = snapshot.damage;
  }

  /** Cars that can be bumped into. Finished and disconnected ones can be driven through. */
  solid(now: number, except?: ReadonlySet<string>): CarState[] {
    return [...this.cars.values()]
      .filter((c) => !except?.has(c.player.id) && c.player.finish === null && !c.remote.isStale(now))
      .map((c) => c.remote.sample(now));
  }

  update(now: number, eye: Vector3, dt: number): void {
    for (const car of this.cars.values()) {
      const current = car.remote.sample(now);
      const latest = car.remote.latest;
      const controls = { handbrake: latest?.controls.handbrake ?? false, brake: latest?.controls.braking ? 1 : 0 };
      car.rig.update({ previous: current, current, blend: 1, controls, damage: car.damage, offRoad: latest?.offRoad ?? false }, eye, dt);
      car.shown = current;
    }
  }

  /** Everything needed to go on driving this car here. */
  handOver(id: string, now: number): { car: CarState; damage: Damage; progress: number; score: number } | null {
    const car = this.cars.get(id);
    return car?.remote.latest ? { car: { ...car.remote.sample(now) }, damage: car.damage, progress: car.remote.latest.progress, score: car.remote.latest.score ?? 0 } : null;
  }

  list(): { player: PlayerInfo; progress: number; score: number; x: number; z: number }[] {
    return [...this.cars.values()].map(({ player, remote, shown }) => ({
      player, x: shown.x, z: shown.z, progress: remote.latest?.progress ?? -gridPlace(player.slot).behind, score: player.score ?? remote.latest?.score ?? 0,
    }));
  }
}
