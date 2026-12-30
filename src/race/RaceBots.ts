import { botSkills, type BotLevel } from '../config/bots';
import { itemConfig } from '../config/items';
import { mod } from '../core/math';
import { ItemField, type ItemEvent } from '../items/ItemField';
import { localVelocity, noControls, type CarState, type Controls } from '../physics/carPhysics';
import { addImpact, noDamage, type Damage } from '../physics/damage';
import type { TrackPath } from '../tracks/TrackPath';
import { RacingDriver } from './RacingDriver';
import { CarSimulation, gridPlace } from './Simulation';

interface RaceBot {
  id: string;
  sim: CarSimulation;
  driver: RacingDriver;
  items: ItemField | null;
  controls: Controls;
  progress: number;
  finished: boolean;
}

/** A place in the race to continue from, when another player's game takes over the bots. */
export interface BotState { car: CarState; damage: Damage; progress: number; clock: number; score: number }

/** The bots of an online race or drift contest, driven by the host's game. */
export interface HostedBots {
  readonly bots: { id: string; sim: CarSimulation; controls: Controls; progress: number; finished: boolean; score?: { total: number } }[];
  add(id: string, slot: number, from?: BotState): void;
  keep(ids: ReadonlySet<string>): void;
  step(dt: number, humans: readonly CarState[], order: readonly string[]): void;
  /** Only with items. */
  receive?(event: ItemEvent, from: string): void;
  /** Lets bots finish at once when all real players are done. Without it, their times are estimated. */
  finishRest?(): void;
}

export interface BotEvents {
  onItem(id: string, event: ItemEvent): void;
  onFinish(id: string): void;
}

/** All bots of one online race. They run in the host's game, which sends them to the other players. */
export class RaceBots implements HostedBots {
  readonly bots: RaceBot[] = [];

  constructor(
    private readonly path: TrackPath, private readonly laps: number, private readonly level: BotLevel,
    private readonly withItems: boolean, private readonly events: BotEvents, private readonly random: () => number = Math.random,
  ) {}

  add(id: string, slot: number, from?: BotState): void {
    const grid = gridPlace(slot);
    const sim = new CarSimulation(this.path, grid);
    if (from) {
      Object.assign(sim.car, from.car);
      sim.projection = this.path.project(sim.car.x, sim.car.z);
      sim.clock = from.clock;
      sim.damage = from.damage;
    }
    this.bots.push({
      id, sim, progress: from?.progress ?? -grid.behind, finished: false, controls: noControls(),
      driver: new RacingDriver(botSkills[this.level].race, this.random),
      items: this.withItems ? new ItemField(this.path, id, this.random) : null,
    });
  }

  /** Removes bots that are no longer in the room. */
  keep(ids: ReadonlySet<string>): void {
    for (let i = this.bots.length - 1; i >= 0; i--) if (!ids.has(this.bots[i].id)) this.bots.splice(i, 1);
  }

  /** `humans` are the cars of real players, `order` everyone still racing from first to last. */
  step(dt: number, humans: readonly CarState[], order: readonly string[]): void {
    for (const bot of this.bots) {
      const { sim, driver, items } = bot;
      const rivals = [...humans, ...this.bots.filter((b) => b !== bot && !b.finished).map((b) => b.sim.car)];
      if (bot.finished) {
        bot.controls = { ...noControls(), brake: localVelocity(sim.car).forward > 1 ? 0.6 : 0 };
        sim.step(bot.controls);
        items?.advance(dt);
        continue;
      }
      bot.controls = driver.drive(sim, items, rivals, dt);
      sim.step(bot.controls, rivals);
      const half = this.path.length / 2;
      bot.progress += mod(sim.projection.distance - bot.progress + half, this.path.length) - half;
      if (items) this.stepItems(bot, items, rivals, order, dt);
      if (bot.progress >= this.laps * this.path.length) {
        bot.finished = true;
        this.events.onFinish(bot.id);
      }
    }
  }

  /** Takes in an item event of a real player. */
  receive(event: ItemEvent, from: string): void {
    for (const bot of this.bots) if (bot.id !== from) bot.items?.receive(event, from);
  }

  private stepItems(bot: RaceBot, items: ItemField, rivals: readonly CarState[], order: readonly string[], dt: number): void {
    const { id, sim } = bot;
    const place = Math.max(0, order.indexOf(id));
    const { events, hit } = items.step(dt, sim.car, bot.progress, order.length > 1 ? place / (order.length - 1) : 0.5);
    for (const e of events) this.emit(id, e);
    if (hit && !hit.blocked) sim.damage = addImpact(sim.damage, itemConfig.impact[hit.by], hit.by === 'rocket' ? -1 : 1, 0);

    const slot = bot.driver.chooseItem(sim, items, rivals, place === 0, dt);
    if (slot === null) return;
    const item = items.held[slot];
    const event = items.use(slot, sim.car, bot.progress, sim.projection.lateral, order[place - 1] ?? null);
    if (item === 'repair') sim.damage = noDamage();
    if (event) this.emit(id, event);
  }

  private emit(id: string, event: ItemEvent): void {
    this.receive(event, id);
    this.events.onItem(id, event);
  }
}
