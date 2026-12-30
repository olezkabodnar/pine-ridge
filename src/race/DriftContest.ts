import { BOT_NAMES, botSkills, type BotLevel } from '../config/bots';
import { driftCar } from '../config/drift';
import { botLook, type CarLook } from '../config/garage';
import { localVelocity, noControls, type CarState, type Controls } from '../physics/carPhysics';
import type { TrackPath } from '../tracks/TrackPath';
import { DriftDriver } from './DriftDriver';
import { DriftScore } from './DriftScore';
import { CarSimulation, gridPlace, STEP } from './Simulation';
import { TimeTrial } from './TimeTrial';

/** Longest time that is simulated for bots still driving when the player finishes. */
const MAX_REST = 240;

export interface DriftBot {
  name: string;
  slot: number;
  look: CarLook;
  sim: CarSimulation;
  driver: DriftDriver;
  race: TimeTrial;
  score: DriftScore;
  controls: Controls;
  /** The car before the last step, for smooth drawing. */
  previous: CarState;
  finished: boolean;
}

/** Bots that try to score more drift points than the player. The player has the first place on the grid. */
export class DriftContest {
  readonly bots: DriftBot[];

  constructor(path: TrackPath, readonly laps: number, count: number, level: BotLevel, random: () => number = Math.random) {
    this.bots = Array.from({ length: count }, (_, i) => {
      const slot = i + 1;
      const sim = new CarSimulation(path, gridPlace(slot), driftCar);
      const race = new TimeTrial(path.length, path.config.sectors, sim.projection.distance, null);
      const score = new DriftScore(race.progress, null);
      sim.onStunt = (e) => (e === 'sharks' || e === 'lava' || e === 'fall') && score.drop();
      return {
        name: BOT_NAMES[i], slot, look: botLook(i), sim, race, score, driver: new DriftDriver(botSkills[level], random),
        controls: noControls(), previous: { ...sim.car }, finished: false,
      };
    });
  }

  /** Cars that can be bumped into. */
  get solid(): CarState[] {
    return this.bots.filter((b) => !b.finished).map((b) => b.sim.car);
  }

  /** `player` is left out once it has finished. */
  step(player: CarState | null): void {
    for (const bot of this.bots) {
      const { sim, race, score } = bot;
      bot.previous = { ...sim.car };
      if (race.running) {
        const rivals = this.bots.filter((b) => b !== bot && !b.finished).map((b) => b.sim.car);
        if (player) rivals.push(player);
        bot.controls = bot.finished ? { ...noControls(), brake: localVelocity(sim.car).forward > 1 ? 0.6 : 0 } : bot.driver.drive(sim, null, rivals, STEP);
        sim.step(bot.controls, bot.finished ? [] : rivals);
      }
      if (bot.finished) continue;
      for (const e of race.update(STEP, sim.projection.distance)) if (e.type === 'lap') score.finishLap();
      if (race.lap > this.laps) bot.finished = true;
      else if (race.running) score.step(STEP, sim.car, race.progress, sim.canDrift, sim.railImpact);
    }
  }

  /** Lets the bots that are still driving finish at once, so a fast player does not cut their laps short. */
  finishRest(): void {
    for (let t = 0; t < MAX_REST && this.bots.some((b) => !b.finished); t += STEP) this.step(null);
  }
}
