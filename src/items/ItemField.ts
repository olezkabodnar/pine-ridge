import { ITEM_KINDS, itemConfig as cfg, type ItemKind } from '../config/items';
import { lerp } from '../core/math';
import type { CarState } from '../physics/carPhysics';
import type { TrackPath } from '../tracks/TrackPath';

/** Sent to the other players, so every game shows the same items. */
export type ItemEvent =
  /** A box was collected. */
  | { k: 'box'; i: number }
  | { k: 'oil'; id: string; x: number; z: number }
  /** `from` is the distance driven by the shooter, `side` their offset from the centre line. */
  | { k: 'rocket'; id: string; target: string; from: number; side: number }
  /** An oil slick or rocket reached a car. `hit` is false if a shield stopped it. */
  | { k: 'gone'; id: string; hit: boolean };

export interface Box { x: number; y: number; z: number; returnsIn: number }
export interface Oil { x: number; z: number; owner: string; age: number }
export interface Rocket { owner: string; target: string; progress: number; side: number; age: number }

export interface ItemHit { by: 'oil' | 'rocket'; owner: string; blocked: boolean }
export interface ItemStep { events: ItemEvent[]; picked: ItemKind | null; hit: ItemHit | null }

/** Picks an item. `rank` is 0 for the leader and 1 for the last car. */
export function drawItem(rank: number, random: () => number): ItemKind {
  const odds = ITEM_KINDS.map((kind) => lerp(cfg.leaderOdds[kind], cfg.lastOdds[kind], rank));
  let roll = random() * odds.reduce((a, b) => a + b, 0);
  const index = odds.findIndex((o) => (roll -= o) < 0);
  return ITEM_KINDS[index < 0 ? 0 : index];
}

/**
 * All items on the track, as seen by one player.
 * Each player's game decides only what happens to its own car, and tells the others.
 */
export class ItemField {
  /** One entry per slot; null is empty. */
  readonly held: (ItemKind | null)[] = Array(cfg.slots).fill(null);
  readonly boxes: Box[];
  readonly oils = new Map<string, Oil>();
  readonly rockets = new Map<string, Rocket>();
  private safeFor = 0;
  private nextId = 0;

  constructor(path: TrackPath, private readonly me: string, private readonly random: () => number = Math.random) {
    this.boxes = path.config.itemRows.flatMap((distance) =>
      cfg.lanes.map((lane) => {
        const { x, y, z } = path.pointAt(distance, lane);
        return { x, y, z, returnsIn: 0 };
      }),
    );
  }

  /** True while a rocket is chasing this player. */
  get threatened(): boolean {
    return [...this.rockets.values()].some((r) => r.target === this.me);
  }

  /** Moves everything on, and checks this player's car. `rank` is as in `drawItem`. */
  step(dt: number, car: CarState, progress: number, rank: number): ItemStep {
    const result: ItemStep = { events: [], picked: null, hit: null };
    this.advance(dt);
    this.safeFor = car.stun > 0 ? cfg.recovery : Math.max(0, this.safeFor - dt);

    const near = (p: { x: number; z: number }, radius: number) => Math.hypot(p.x - car.x, p.z - car.z) < radius;
    const free = this.held.indexOf(null);
    if (free >= 0) {
      const i = this.boxes.findIndex((b) => b.returnsIn === 0 && near(b, cfg.boxRadius));
      if (i >= 0) {
        this.boxes[i].returnsIn = cfg.boxReturn;
        this.held[free] = result.picked = drawItem(rank, this.random);
        result.events.push({ k: 'box', i });
      }
    }

    for (const [id, oil] of this.oils) {
      if (!near(oil, cfg.oilRadius) || (oil.owner === this.me && oil.age < cfg.oilArmTime)) continue;
      this.oils.delete(id);
      this.hitCar(car, id, 'oil', oil.owner, result);
    }
    for (const [id, rocket] of this.rockets) {
      if (rocket.target !== this.me || rocket.progress < progress - 1.5) continue;
      this.rockets.delete(id);
      this.hitCar(car, id, 'rocket', rocket.owner, result);
    }
    return result;
  }

  /** Uses the item in a slot. `target` is the car ahead, if any. */
  use(slot: number, car: CarState, progress: number, side: number, target: string | null): ItemEvent | null {
    const item = this.held[slot];
    if (!item || car.stun > 0) return null;
    this.held[slot] = null;
    if (item === 'nitro') car.nitro = 1;
    else if (item === 'shield') car.shield = cfg.shieldTime;
    else {
      const id = `${this.me.slice(0, 8)}-${this.nextId++}`;
      const event: ItemEvent =
        item === 'oil'
          ? {
              k: 'oil', id,
              x: car.x - Math.sin(car.heading) * cfg.oilDropDistance,
              z: car.z - Math.cos(car.heading) * cfg.oilDropDistance,
            }
          : { k: 'rocket', id, target: target ?? '', from: progress, side };
      this.receive(event, this.me);
      return event;
    }
    return null;
  }

  receive(e: ItemEvent, from: string): void {
    if (e.k === 'box') {
      if (this.boxes[e.i]) this.boxes[e.i].returnsIn = cfg.boxReturn;
    } else if (e.k === 'oil') this.oils.set(e.id, { x: e.x, z: e.z, owner: from, age: 0 });
    else if (e.k === 'rocket') this.rockets.set(e.id, { owner: from, target: e.target, progress: e.from, side: e.side, age: 0 });
    else {
      this.oils.delete(e.id);
      this.rockets.delete(e.id);
    }
  }

  /** Moves boxes, oil and rockets on without checking any car. */
  advance(dt: number): void {
    for (const b of this.boxes) b.returnsIn = Math.max(0, b.returnsIn - dt);
    for (const [id, oil] of this.oils) {
      oil.age += dt;
      if (oil.age > cfg.oilLife) this.oils.delete(id);
    }
    for (const [id, r] of this.rockets) {
      r.age += dt;
      r.progress += cfg.rocketSpeed * dt;
      if (r.age > cfg.rocketLife) this.rockets.delete(id);
    }
  }

  private hitCar(car: CarState, id: string, by: ItemHit['by'], owner: string, result: ItemStep): void {
    const blocked = car.shield > 0 || this.safeFor > 0;
    if (car.shield > 0) car.shield = 0;
    else if (!blocked) {
      car.stun = by === 'oil' ? cfg.oilStun : cfg.rocketStun;
      this.safeFor = cfg.recovery;
    }
    result.events.push({ k: 'gone', id, hit: !blocked });
    result.hit = { by, owner, blocked };
  }
}
