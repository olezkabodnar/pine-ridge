import { ITEM_KINDS, itemConfig as cfg, type BoxKind, type HeldItem, type ItemKind } from '../config/items';
import { lerp } from '../core/math';
import type { CarState } from '../physics/carPhysics';
import type { TrackPath } from '../tracks/TrackPath';

/** Sent to the other players, so every game shows the same items. */
export type ItemEvent =
  /** A box was collected. `blast` means it blew up. */
  | { k: 'box'; i: number; blast?: true }
  | { k: TrapKind; id: string; x: number; z: number }
  /** Weakens the cars around this place, once. */
  | { k: 'emp'; id: string; x: number; z: number }
  /** `from` is the distance driven by the shooter, `side` their offset from the centre line. */
  | { k: 'rocket'; id: string; target: string; from: number; side: number }
  /** An item reached a car. `hit` is false if it was blocked. */
  | { k: 'gone'; id: string; hit: boolean };

export type TrapKind = 'oil' | 'mine';
export interface Box { x: number; y: number; z: number; kind: BoxKind; returnsIn: number }
/** Oil or a mine, lying on the road. */
export interface Trap { kind: TrapKind; x: number; z: number; owner: string; age: number }
export interface Rocket { owner: string; target: string; progress: number; side: number; age: number }
export interface Pulse { x: number; z: number; owner: string; age: number; checked: boolean }

export interface ItemHit { by: TrapKind | 'rocket' | 'emp' | 'blast'; owner: string; blocked: boolean }
export interface ItemStep { events: ItemEvent[]; picked: ItemKind[]; hit: ItemHit | null }

/** Pulses are kept for a while after they are drawn, to know whose they were when a hit is reported. */
const PULSE_LIFE = 3;

/** Picks an item. `rank` is 0 for the leader and 1 for the last car. */
export function drawItem(rank: number, random: () => number, { leader, last } = cfg.odds): ItemKind {
  const odds = ITEM_KINDS.map((kind) => lerp(leader[kind] ?? 0, last[kind] ?? 0, rank));
  let roll = random() * odds.reduce((a, b) => a + b, 0);
  const index = odds.findIndex((o) => (roll -= o) < 0);
  return ITEM_KINDS[index < 0 ? 0 : index];
}

/** Where a row of boxes starts, in metres from the start line. */
function rowDistance(row: number, trackLength: number): number {
  const { after, before } = cfg.startGap;
  return lerp(after, trackLength - before, row / (cfg.rows.length - 1));
}

/**
 * All items on the track, as seen by one player.
 * Each player's game decides only what happens to its own car, and tells the others.
 */
export class ItemField {
  /** One entry per slot; null is empty. */
  readonly held: (HeldItem | null)[] = Array(cfg.slots).fill(null);
  readonly boxes: Box[];
  readonly traps = new Map<string, Trap>();
  readonly rockets = new Map<string, Rocket>();
  readonly pulses = new Map<string, Pulse>();
  private safeFor = 0;
  private nextId = 0;

  constructor(path: TrackPath, private readonly me: string, private readonly random: () => number = Math.random) {
    this.boxes = cfg.rows.flatMap((row, i) =>
      row.map(([right, along, kind = 'yellow']) => {
        const { x, y, z } = path.pointAt(path.plainRoad(rowDistance(i, path.length), 10) + along, right);
        return { x, y, z, kind, returnsIn: 0 };
      }),
    );
  }

  /** True while a rocket is chasing this player. */
  get threatened(): boolean {
    return [...this.rockets.values()].some((r) => r.target === this.me);
  }

  /** Moves everything on, and checks this player's car. `rank` is as in `drawItem`. */
  step(dt: number, car: CarState, progress: number, rank: number): ItemStep {
    const result: ItemStep = { events: [], picked: [], hit: null };
    this.advance(dt);
    this.safeFor = car.stun > 0 ? cfg.recovery : Math.max(0, this.safeFor - dt);

    const near = (p: { x: number; z: number }, radius: number) => Math.hypot(p.x - car.x, p.z - car.z) < radius;
    if (this.held.includes(null)) {
      const i = this.boxes.findIndex((b) => b.returnsIn === 0 && near(b, cfg.boxRadius));
      if (i >= 0) this.openBox(i, car, rank, result);
    }

    for (const [id, trap] of this.traps) {
      const radius = trap.kind === 'oil' ? cfg.oilRadius : cfg.mineRadius;
      // Ghosts leave traps in place for the next car
      if (car.ghost > 0 || car.y > 1.5 || !near(trap, radius) || (trap.owner === this.me && trap.age < cfg.armTime)) continue;
      this.traps.delete(id);
      this.hitCar(car, trap.kind, trap.owner, result, id);
    }
    for (const [id, rocket] of this.rockets) {
      if (rocket.target !== this.me || rocket.progress < progress - 1.5) continue;
      this.rockets.delete(id);
      this.hitCar(car, 'rocket', rocket.owner, result, id);
    }
    for (const [id, pulse] of this.pulses) {
      if (pulse.checked) continue;
      pulse.checked = true;
      if (pulse.owner !== this.me && near(pulse, cfg.empRadius)) this.hitCar(car, 'emp', pulse.owner, result, id);
    }
    return result;
  }

  /** Uses the item in a slot. `target` is the car ahead, if any. Repair kits are applied by the caller, which knows the damage. */
  use(slot: number, car: CarState, progress: number, side: number, target: string | null): ItemEvent | null {
    const item = this.held[slot];
    if (!item || car.stun > 0) return null;
    this.held[slot] = item === 'triple' ? 'rocket2' : item === 'rocket2' ? 'rocket' : null;
    const id = `${this.me.slice(0, 8)}-${this.nextId++}`;
    let event: ItemEvent;
    switch (item) {
      case 'nitro':
        car.nitro = 1;
        return null;
      case 'shield':
        car.shield = cfg.shieldTime;
        return null;
      case 'ghost':
        car.ghost = cfg.ghostTime;
        return null;
      case 'repair':
        return null;
      case 'oil':
      case 'mine':
        event = {
          k: item, id,
          x: car.x - Math.sin(car.heading) * cfg.dropDistance,
          z: car.z - Math.cos(car.heading) * cfg.dropDistance,
        };
        break;
      case 'emp':
        event = { k: 'emp', id, x: car.x, z: car.z };
        break;
      default:
        event = { k: 'rocket', id, target: target ?? '', from: progress, side };
    }
    this.receive(event, this.me);
    return event;
  }

  receive(e: ItemEvent, from: string): void {
    if (e.k === 'box') {
      if (this.boxes[e.i]) this.boxes[e.i].returnsIn = cfg.boxReturn;
    } else if (e.k === 'rocket') this.rockets.set(e.id, { owner: from, target: e.target, progress: e.from, side: e.side, age: 0 });
    else if (e.k === 'emp') this.pulses.set(e.id, { x: e.x, z: e.z, owner: from, age: 0, checked: false });
    else if (e.k === 'gone') {
      // One pulse can hit several cars, so it stays
      this.traps.delete(e.id);
      this.rockets.delete(e.id);
    } else this.traps.set(e.id, { kind: e.k, x: e.x, z: e.z, owner: from, age: 0 });
  }

  /** Moves everything on without checking any car. */
  advance(dt: number): void {
    for (const b of this.boxes) b.returnsIn = Math.max(0, b.returnsIn - dt);
    for (const [id, trap] of this.traps) {
      trap.age += dt;
      if (trap.age > (trap.kind === 'oil' ? cfg.oilLife : cfg.mineLife)) this.traps.delete(id);
    }
    for (const [id, r] of this.rockets) {
      r.age += dt;
      r.progress += cfg.rocketSpeed * dt;
      if (r.age > cfg.rocketLife) this.rockets.delete(id);
    }
    for (const [id, pulse] of this.pulses) {
      pulse.age += dt;
      if (pulse.age > PULSE_LIFE) this.pulses.delete(id);
    }
  }

  private openBox(i: number, car: CarState, rank: number, result: ItemStep): void {
    const box = this.boxes[i];
    box.returnsIn = cfg.boxReturn;
    if (box.kind === 'red' && this.random() < cfg.redBlastChance) {
      result.events.push({ k: 'box', i, blast: true });
      this.hitCar(car, 'blast', this.me, result);
      return;
    }
    result.events.push({ k: 'box', i });
    const count = box.kind === 'blue' ? this.held.filter((h) => h === null).length : 1;
    for (let n = 0; n < count; n++) {
      const item = drawItem(rank, this.random, box.kind === 'red' ? cfg.redOdds : cfg.odds);
      this.held[this.held.indexOf(null)] = item;
      result.picked.push(item);
    }
  }

  /** `id` is set for items that the other players know about. */
  private hitCar(car: CarState, by: ItemHit['by'], owner: string, result: ItemStep, id?: string): void {
    const blocked = car.ghost > 0 || car.shield > 0 || this.safeFor > 0;
    if (!blocked) {
      if (by === 'emp') {
        car.emp = cfg.empTime;
        car.nitro = 0;
      } else {
        car.stun = cfg.stun[by];
        this.safeFor = cfg.recovery;
      }
    } else if (car.ghost === 0) car.shield = 0;
    if (id !== undefined) result.events.push({ k: 'gone', id, hit: !blocked });
    result.hit = { by, owner, blocked };
  }
}
