import { botSkills, type BotLevel } from '../config/bots';
import { driftCar } from '../config/drift';
import { localVelocity, noControls, type CarState, type Controls } from '../physics/carPhysics';
import type { TrackPath } from '../tracks/TrackPath';
import { DriftDriver } from './DriftDriver';
import { DriftScore } from './DriftScore';
import type { BotState, HostedBots } from './RaceBots';
import { CarSimulation, gridPlace, STEP } from './Simulation';
import { TimeTrial } from './TimeTrial';

/** Longest time that is simulated for bots still driving when the players are done. */
const MAX_REST = 240;

export interface DriftBot {
  id: string;
  slot: number;
  sim: CarSimulation;
  driver: DriftDriver;
  race: TimeTrial;
  score: DriftScore;
  controls: Controls;
  /** The car before the last step, for smooth drawing. */
  previous: CarState;
  progress: number;
  finished: boolean;
}

/** Bots that try to score more drift points than the players. Alone they run in the player's game, online in the host's. */
export class DriftContest implements HostedBots {
  readonly bots: DriftBot[] = [];

  constructor(
    private readonly path: TrackPath, readonly laps: number, private readonly level: BotLevel,
    private readonly onFinish: (bot: DriftBot) => void = () => {}, private readonly random: () => number = Math.random,
  ) {}

  add(id: string, slot: number, from?: BotState): void {
    const { path } = this;
    const sim = new CarSimulation(path, gridPlace(slot), driftCar);
    if (from) {
      Object.assign(sim.car, from.car);
      sim.projection = path.project(sim.car.x, sim.car.z);
      sim.clock = from.clock;
      sim.damage = from.damage;
    }
    const race = new TimeTrial(path.length, path.config.sectors, sim.projection.distance, null);
    // The players' countdown decides when the bots start
    race.countdown = 0;
    if (from) {
      race.progress = from.progress;
      race.lap = Math.max(1, Math.floor(from.progress / path.length) + 1);
    }
    const score = new DriftScore(race.progress, null, from?.score);
    sim.onStunt = (e) => (e === 'sharks' || e === 'lava' || e === 'fall') && score.drop();
    this.bots.push({
      id, slot, sim, race, score, driver: new DriftDriver(botSkills[this.level], this.random),
      controls: noControls(), previous: { ...sim.car }, progress: race.progress, finished: false,
    });
  }

  /** Removes bots that are no longer in the room. */
  keep(ids: ReadonlySet<string>): void {
    for (let i = this.bots.length - 1; i >= 0; i--) if (!ids.has(this.bots[i].id)) this.bots.splice(i, 1);
  }

  /** Cars that can be bumped into. */
  get solid(): CarState[] {
    return this.bots.filter((b) => !b.finished).map((b) => b.sim.car);
  }

  /** `humans` are the cars of real players who have not finished. */
  step(dt: number, humans: readonly CarState[]): void {
    for (const bot of this.bots) {
      const { sim, race, score } = bot;
      bot.previous = { ...sim.car };
      if (bot.finished) {
        bot.controls = { ...noControls(), brake: localVelocity(sim.car).forward > 1 ? 0.6 : 0 };
        sim.step(bot.controls);
        continue;
      }
      const rivals = [...humans, ...this.bots.filter((b) => b !== bot && !b.finished).map((b) => b.sim.car)];
      bot.controls = bot.driver.drive(sim, null, rivals, dt);
      sim.step(bot.controls, rivals);
      for (const e of race.update(dt, sim.projection.distance)) if (e.type === 'lap') score.finishLap();
      bot.progress = race.progress;
      if (race.lap > this.laps) {
        bot.finished = true;
        this.onFinish(bot);
      } else score.step(dt, sim.car, race.progress, sim.canDrift, sim.railImpact);
    }
  }

  /** Lets the bots that are still driving finish at once, so fast players do not cut their laps short. */
  finishRest(): void {
    for (let t = 0; t < MAX_REST && this.bots.some((b) => !b.finished); t += STEP) this.step(STEP, []);
  }
}
