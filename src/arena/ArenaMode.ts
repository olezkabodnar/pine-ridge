import type { Vector3 } from 'three';
import type { GameAudio } from '../audio/GameAudio';
import { arenaCar, ballConfig, padConfig, REPLAY_TIME, replayConfig, TEAMS, type Team } from '../config/arena';
import type { BotLevel } from '../config/bots';
import { botLook, type CarLook } from '../config/garage';
import type { View } from '../core/View';
import { packSnapshot, unpackSnapshot, type BallEvent, type ClientMessage, type PlayerInfo, type RoomInfo } from '../net/protocol';
import { RemoteCar } from '../net/RemoteCar';
import { lerp } from '../core/math';
import { localVelocity, type CarState } from '../physics/carPhysics';
import { noDamage } from '../physics/damage';
import { STADIUM_THEME } from '../tracks/themes';
import type { Hud, Screen } from '../ui/Hud';
import { CarRig } from '../vehicles/CarRig';
import type { Ground } from '../vehicles/CarView';
import { ArenaCamera } from './ArenaCamera';
import { ArenaCar, noArenaControls, settle, type ArenaControls } from './ArenaCar';
import { ArenaView } from './ArenaView';
import { createBall, hitBall, stepBall, type Ball } from './ball';
import { Bot } from './bot';
import { createPads, scoringTeam, type Pad } from './geometry';
import { Match } from './Match';
import { Replay } from './Replay';

const STEP = 1 / 120;
const CAR_INTERVAL = 1 / 20;
const BALL_INTERVAL = 1 / 15;
/** Shortest time between two ball messages, in milliseconds. */
const TOUCH_GAP = 60;
/** After this many seconds in the goal, anyone may report it, in case the last player to touch the ball lost the connection. */
const GOAL_PATIENCE = 0.5;

const FLAT: Ground = { project: () => ({ height: 0, grade: 0, tx: 0, tz: 1 }) };
const NO_DAMAGE = noDamage();
const BOT = 'bot';
const ME = 'me';

interface Online {
  room: RoomInfo;
  me: PlayerInfo;
  sendIn: number;
  ballIn: number;
  lastBallAt: number;
}

interface Other { player: PlayerInfo; remote: RemoteCar; rig: CarRig }
/** A bot that is simulated here: alone, or as the host of a room. */
interface LocalBot { team: Team; car: ArenaCar; brain: Bot; previous: CarState; rig: CarRig }
interface TeamCar { team: Team; state: CarState }

/** The predicted place of a car is a little off where the wall curves. */
function sampleOnSurface(remote: RemoteCar, now: number): CarState {
  const state = { ...remote.sample(now) };
  if (!state.air) settle(state);
  return state;
}

/**
 * The ball game, solo against a bot or online.
 *
 * Every game simulates its own car and the ball, and the host's game also the bots. Whoever touched the ball last owns it, and their version
 * replaces everybody else's. The server keeps the clock and the score.
 */
export class ArenaMode {
  active = false;
  private readonly pads: Pad[] = createPads();
  private readonly drawing: ArenaView;
  private readonly camera: ArenaCamera;
  private readonly rigs = new Map<string, CarRig>();
  private readonly others = new Map<string, Other>();
  private online: Online | null = null;
  private solo = false;
  private readonly bots = new Map<string, LocalBot>();
  private team: Team = 0;
  private car = new ArenaCar(0, 0);
  private previous: CarState = { ...this.car.state };
  private rig: CarRig;
  private match = new Match();
  private ball = createBall();
  private previousBall: Ball = { ...this.ball };
  /** Distance between where the ball was drawn and where it really is, after a correction. */
  private slip = { x: 0, y: 0, z: 0 };
  private seq = 0;
  private owner = ME;
  /** The local car, own or bot, that touched the ball last. */
  private toucher = ME;
  private lastTouch: [string | null, string | null] = [null, null];
  private goalFor = 0;
  private goalReported = false;
  private shown = { round: 0, phase: '', count: 0 };
  private readonly replay = new Replay();
  /** Set while a replay is on. `scored` turns true when it reaches the goal. */
  private replaying: { started: boolean; canSkip: boolean; scored: boolean; side: number } | null = null;
  private goalAt = 0;
  private accumulator = 0;
  private time = 0;

  constructor(
    private readonly view: View,
    private readonly audio: GameAudio,
    private readonly hud: Hud,
    private readonly hooks: { send(message: ClientMessage): void; soloOver(): void; look(): CarLook; showParty(dt: number): void },
  ) {
    this.drawing = new ArenaView(view.scene, this.pads);
    this.drawing.hide();
    this.camera = new ArenaCamera(view.camera);
    this.rig = this.rigFor(0, 0, hooks.look());
    this.rig.hide();
  }

  get isOnline(): boolean {
    return this.online !== null;
  }

  enter(): void {
    this.active = true;
    this.view.setTheme(STADIUM_THEME);
    this.drawing.group.visible = true;
    this.team = 0;
    this.useRig(this.rigFor(0, 0, this.hooks.look()));
    this.resetRound();
  }

  /** The player changed the car while the stadium is shown. */
  refreshLook(): void {
    if (this.active && !this.isOnline) this.useRig(this.rigFor(0, 0, this.hooks.look()));
  }

  exit(): void {
    this.stop();
    this.active = false;
    this.drawing.hide();
    this.rig.hide();
  }

  startSolo(): void {
    this.stop();
    this.solo = true;
    this.team = 0;
    this.useRig(this.rigFor(0, 0, this.hooks.look()));
    this.addBot(BOT, 1, 'normal', new ArenaCar(1, 0), this.rigFor(1, 0, botLook(1)), 'Bot');
    this.begin(new Match());
  }

  startOnline(room: RoomInfo, me: PlayerInfo): void {
    this.stop();
    this.online = { room, me, sendIn: 0, ballIn: 0, lastBallAt: 0 };
    this.team = me.team;
    this.useRig(this.rigFor(me.team, me.slot, me.look));
    const match = new Match();
    if (room.match) match.sync(room.match);
    for (const player of room.players) {
      if (player.id === me.id || !player.racing) continue;
      const rig = this.rigFor(player.team, player.slot, player.look);
      rig.setName(player.name);
      rig.show();
      this.others.set(player.id, { player, rig, remote: new RemoteCar(this.kickoffCar(room, player).state) });
    }
    this.takeOverBots();
    this.begin(match);
  }

  private addBot(id: string, team: Team, level: BotLevel, car: ArenaCar, rig: CarRig, name: string): void {
    rig.setName(name);
    rig.show();
    this.bots.set(id, { team, car, rig, brain: new Bot(team, level), previous: { ...car.state } });
  }

  /** The host simulates the bots. If the host leaves, the next one goes on from where they are. */
  private takeOverBots(): void {
    const { online } = this;
    if (!online || online.room.hostId !== online.me.id) return;
    for (const [id, { player, remote, rig }] of this.others) {
      if (!player.bot) continue;
      const car = new ArenaCar(player.team, 0);
      Object.assign(car.state, remote.sample(performance.now()));
      this.others.delete(id);
      this.addBot(id, player.team, online.room.bots.level, car, rig, player.name);
    }
  }

  /** Ends the match, but keeps showing the stadium. */
  stop(): void {
    for (const other of this.others.values()) other.rig.hide();
    this.others.clear();
    for (const bot of this.bots.values()) bot.rig.hide();
    this.bots.clear();
    this.online = null;
    this.solo = false;
    this.match = new Match();
    this.hud.clearMessages();
    if (this.active) {
      this.rig.show();
      this.resetRound();
    }
  }

  updateRoom(room: RoomInfo, me: PlayerInfo): void {
    if (!this.online) return;
    Object.assign(this.online, { room, me });
    if (room.match) this.match.sync(room.match);
    for (const [id, other] of this.others) {
      const player = room.players.find((p) => p.id === id);
      if (player) other.player = player;
      else {
        other.rig.hide();
        this.others.delete(id);
      }
    }
    for (const [id, bot] of this.bots) {
      if (room.players.some((p) => p.id === id)) continue;
      bot.rig.hide();
      this.bots.delete(id);
    }
    this.takeOverBots();
    // Somebody must look after the ball
    if (!room.players.some((p) => p.id === this.owner)) this.owner = room.hostId;
  }

  receiveState(id: string, packed: number[], now: number): void {
    this.others.get(id)?.remote.push(unpackSnapshot(packed), now);
  }

  receiveBall(id: string, e: BallEvent): void {
    if (!this.online || e.round !== this.match.info.round) return;
    if (e.k === 'pad') {
      if (this.pads[e.i]) this.usePad(this.pads[e.i]);
      return;
    }
    // The newest touch wins. If two players touch it at once, everyone picks the same one.
    if (e.seq < this.seq || (e.seq === this.seq && id > this.owner)) return;
    this.seq = e.seq;
    this.owner = id;
    const player = this.online.room.players.find((p) => p.id === (e.by ?? id));
    if (player) this.lastTouch[player.team] = player.id;
    const [x, y, z, vx, vy, vz] = e.s;
    const { ball, slip } = this;
    for (const [axis, value] of [['x', x], ['y', y], ['z', z]] as const) slip[axis] += ball[axis] - value;
    if (Math.hypot(slip.x, slip.y, slip.z) > 14) this.slip = { x: 0, y: 0, z: 0 };
    this.previousBall = this.ball = { x, y, z, vx, vy, vz };
  }

  toggleBallCam(): void {
    this.camera.ballCam = !this.camera.ballCam;
    this.hud.notice(this.camera.ballCam ? 'Camera follows the ball' : 'Camera follows the car');
  }

  frame(dt: number, screen: Screen, input: ArenaControls): void {
    const now = performance.now();
    const { online } = this;
    const running = online !== null || (this.solo && screen === 'racing');
    // Only solo, because online everyone watches together
    if (this.replaying && this.solo && screen === 'racing') {
      // A key still held from before the goal does not count
      if (!input.jump) this.replaying.canSkip = true;
      else if (this.replaying.canSkip) this.match.skipCelebration();
    }
    const active = screen === 'racing' && this.match.info.phase !== 'over' && !this.replaying;
    const controls = active ? input : noArenaControls();
    this.time += dt;

    if (running) {
      if (online) this.match.follow(dt);
      else this.match.step(dt);
      this.announce();
      const remotes = [...this.others.values()].filter((o) => !o.remote.isStale(now)).map((o) => ({ team: o.player.team, state: sampleOnSurface(o.remote, now) }));
      this.accumulator += dt;
      while (this.accumulator >= STEP) {
        this.accumulator -= STEP;
        this.step(controls, remotes);
      }
      if (online) this.sendUpdates(online, controls, dt);
      if (this.match.finished && this.solo) {
        this.stop();
        this.hooks.soloOver();
        return;
      }
    }

    const { state } = this.car;
    const { forward, right } = localVelocity(state);
    const eye = this.view.camera.position;
    let sliding = 0;
    this.updateReplay();
    if (this.replaying) {
      if (screen !== 'paused' || online) this.drawReplay(eye, dt, screen === 'racing' || screen === 'paused');
    } else if (screen !== 'paused' || online) {
      const blend = this.accumulator / STEP;
      sliding = this.rig.update({ previous: this.previous, current: state, blend, controls, damage: NO_DAMAGE, offRoad: false }, eye, dt);
      for (const { rig, previous, car } of this.bots.values()) {
        rig.update({ previous, current: car.state, blend, controls: noArenaControls(), damage: NO_DAMAGE, offRoad: false }, eye, dt);
      }
      for (const { remote, rig } of this.others.values()) {
        const current = sampleOnSurface(remote, now);
        const braking = remote.latest?.controls.braking ? 1 : 0;
        rig.update({ previous: current, current, blend: 1, controls: { brake: braking, handbrake: false }, damage: NO_DAMAGE, offRoad: false }, eye, dt);
      }
      const fade = Math.exp(-9 * dt);
      for (const axis of ['x', 'y', 'z'] as const) this.slip[axis] *= fade;
      const shown = { ...this.ball };
      for (const axis of ['x', 'y', 'z'] as const) {
        shown[axis] = this.previousBall[axis] + (this.ball[axis] - this.previousBall[axis]) * blend + this.slip[axis];
      }
      shown.y = Math.max(ballConfig.radius, shown.y);
      this.drawing.update(shown, this.pads, eye, dt);
      if (running) this.record(shown, now);
      const watching = screen === 'racing' || screen === 'paused';
      // In the menu, the party stands on the pitch instead
      this.rig.root.visible = watching || online !== null;
      if (watching) this.camera.follow(this.rig.pose, state, shown, dt);
      else if (online) this.camera.showcase(this.time);
      else this.hooks.showParty(dt);
      this.view.focusLight(this.rig.pose.x, 0, this.rig.pose.z);
    }

    const rpm = Math.min(1, 0.12 + (Math.abs(forward) / (arenaCar.topSpeed + arenaCar.nitro.extraTopSpeed)) * 0.88);
    this.hud.updateDash(forward, forward < -0.5 ? -1 : 1 + Math.floor(Math.min(4, Math.abs(forward) / 10)), rpm, state);
    this.hud.setScore(this.match.info);
    this.audio.update(rpm, controls.throttle, sliding, Math.hypot(forward, right), state.nitroActive, running && !this.replaying);
    this.view.render();
  }

  private record(ball: Ball, now: number): void {
    const { phase } = this.match.info;
    if (phase !== 'play' && phase !== 'goal') return;
    const drawn = (state: CarState, { pose }: CarRig): CarState => ({ ...state, x: pose.x, y: pose.y, z: pose.z, heading: pose.heading });
    const cars: Record<string, CarState> = { [ME]: drawn(this.car.state, this.rig) };
    for (const [id, { car, rig }] of this.bots) cars[id] = drawn(car.state, rig);
    for (const [id, { remote, rig }] of this.others) cars[id] = drawn(sampleOnSurface(remote, now), rig);
    this.replay.record({ time: this.time, ball, cars });
  }

  /** Starts and ends the replay. It fills the last part of the celebration. */
  private updateReplay(): void {
    const { phase, phaseLeft, lastGoal } = this.match.info;
    const wanted = phase === 'goal' && phaseLeft <= REPLAY_TIME && lastGoal !== null && this.replay.at(this.goalAt) !== null;
    if (wanted === (this.replaying !== null)) return;
    for (const rig of this.shownRigs().values()) rig.clear();
    if (!wanted) {
      this.replaying = null;
      this.hud.setReplay(null);
      this.drawing.setBallVisible(false);
      return;
    }
    // Watch from the side the ball does not pass
    const end = this.replay.at(this.goalAt)!.from.ball;
    this.replaying = { started: false, canSkip: false, scored: false, side: end.x > 0 ? -1 : 1 };
    this.drawing.clearConfetti();
    this.drawing.setBallVisible(true);
    this.hud.setReplay(`${this.nameOf(lastGoal!.by, lastGoal!.team)} scored`, this.solo);
  }

  private drawReplay(eye: Vector3, dt: number, watch: boolean): void {
    const { replaying } = this;
    const { phaseLeft, lastGoal } = this.match.info;
    const time = this.goalAt + replayConfig.after - phaseLeft * replayConfig.speed;
    const moment = this.replay.at(time);
    if (!replaying || !moment || !lastGoal) return;
    const { from, to, blend } = moment;
    const slow = dt * replayConfig.speed;
    for (const [id, rig] of this.shownRigs()) {
      const [previous, current] = [from.cars[id], to.cars[id]];
      if (previous && current) rig.update({ previous, current, blend, controls: noArenaControls(), damage: NO_DAMAGE, offRoad: false }, eye, slow);
    }
    const ball = { ...from.ball };
    for (const axis of ['x', 'y', 'z'] as const) ball[axis] = lerp(from.ball[axis], to.ball[axis], blend);
    const first = !replaying.started;
    replaying.started = true;
    if (time >= this.goalAt && !replaying.scored) {
      replaying.scored = true;
      this.drawing.celebrate(lastGoal.team, ball);
      this.drawing.setBallVisible(false);
      this.audio.hit(8);
    }
    this.drawing.update(ball, this.pads, eye, slow);
    if (watch) this.camera.replay(ball, lastGoal.team === 0 ? 1 : -1, replaying.side, first, dt);
    else this.camera.showcase(this.time);
    this.view.focusLight(ball.x, 0, ball.z);
  }

  private shownRigs(): Map<string, CarRig> {
    const rigs = new Map([[ME, this.rig]]);
    for (const [id, { rig }] of this.bots) rigs.set(id, rig);
    for (const [id, { rig }] of this.others) rigs.set(id, rig);
    return rigs;
  }

  private step(controls: ArenaControls, remotes: TeamCar[]): void {
    const { phase } = this.match.info;
    this.previous = { ...this.car.state };
    this.previousBall = { ...this.ball };
    for (const bot of this.bots.values()) bot.previous = { ...bot.car.state };
    if (phase === 'countdown') return;

    const cars: TeamCar[] = [{ team: this.team, state: this.car.state }, ...remotes];
    for (const { team, car } of this.bots.values()) cars.push({ team, state: car.state });
    const except = (state: CarState) => cars.filter((c) => c.state !== state);
    const impact = this.car.step(controls, except(this.car.state).map((c) => c.state), STEP);
    if (impact > 5) {
      this.audio.hit(impact * 0.5);
      this.camera.hit(impact);
    }
    for (const pad of this.pads) pad.returnsIn = Math.max(0, pad.returnsIn - STEP);
    this.collect(this.car.state, true);
    for (const { team, car, brain } of this.bots.values()) {
      const near = except(car.state);
      const mates = near.filter((c) => c.team === team).map((c) => c.state);
      car.step(phase === 'play' ? brain.think(car.state, this.ball, this.pads, STEP, mates) : noArenaControls(), near.map((c) => c.state), STEP);
      this.collect(car.state, false);
    }
    if (phase !== 'play') return;

    const bounce = stepBall(this.ball, STEP);
    if (bounce > 6) this.audio.hit(bounce * 0.12);
    const hit = hitBall(this.ball, this.car.state);
    if (hit !== null) {
      if (hit > 2) {
        this.audio.hit(hit * 0.35);
        this.audio.beep(150 + hit * 4, 0.12);
      }
      this.touched(this.online?.me.id ?? ME, this.team, hit);
    }
    for (const [id, bot] of this.bots) {
      const theirs = hitBall(this.ball, bot.car.state);
      if (theirs === null) continue;
      if (theirs > 3) this.audio.hit(theirs * 0.25);
      this.touched(id, bot.team, theirs);
    }
    this.checkGoal();
  }

  /** `id` is the own car or a bot that is simulated here. */
  private touched(id: string, team: Team, hit: number): void {
    this.lastTouch[team] = id;
    this.toucher = id;
    if (!this.online) return;
    const me = this.online.me.id;
    if (this.owner !== me) {
      this.owner = me;
      this.seq++;
      this.online.ballIn = 0;
    } else if (hit > 2) this.online.ballIn = 0;
  }

  private checkGoal(): void {
    const team = scoringTeam(this.ball, ballConfig.radius);
    if (team === null) {
      this.goalFor = 0;
      this.goalReported = false;
      return;
    }
    this.goalFor += STEP;
    const { round } = this.match.info;
    const by = this.lastTouch[team];
    if (!this.online) this.match.goal(round, team, by);
    else if (!this.goalReported && (this.owner === this.online.me.id || this.goalFor > GOAL_PATIENCE)) {
      this.goalReported = true;
      this.hooks.send({ t: 'goal', round, team, by });
    }
  }

  private collect(car: CarState, mine: boolean): void {
    if (car.nitro >= 1) return;
    this.pads.forEach((pad, i) => {
      if (pad.returnsIn > 0 || car.y > 1.5) return;
      if (Math.hypot(pad.x - car.x, pad.z - car.z) > (pad.big ? padConfig.bigRadius : padConfig.smallRadius)) return;
      this.usePad(pad);
      car.nitro = Math.min(1, car.nitro + (pad.big ? padConfig.bigAmount : padConfig.smallAmount));
      if (mine) this.audio.beep(pad.big ? 900 : 700, 0.1);
      if (this.online) this.hooks.send({ t: 'ball', e: { k: 'pad', round: this.match.info.round, i } });
    });
  }

  private usePad(pad: Pad): void {
    pad.returnsIn = pad.big ? padConfig.bigReturn : padConfig.smallReturn;
  }

  private sendUpdates(online: Online, controls: ArenaControls, dt: number): void {
    const now = performance.now();
    online.sendIn -= dt;
    if (online.sendIn <= 0) {
      online.sendIn = CAR_INTERVAL;
      const s = packSnapshot({
        time: now, car: this.car.state, offRoad: false, damage: NO_DAMAGE, progress: 0,
        controls: { braking: controls.brake > 0, handbrake: controls.handbrake },
      });
      this.hooks.send({ t: 'state', s });
      if (this.bots.size > 0) {
        const states = [...this.bots].map(([id, { car }]): [string, number[]] => [id, packSnapshot({
          time: now, car: car.state, offRoad: false, damage: NO_DAMAGE, progress: 0, controls: { braking: false, handbrake: false },
        })]);
        this.hooks.send({ t: 'botStates', s: states });
      }
    }
    online.ballIn -= dt;
    if (this.owner !== online.me.id || this.match.info.phase !== 'play') return;
    if (online.ballIn > 0 || now - online.lastBallAt < TOUCH_GAP) return;
    online.ballIn = BALL_INTERVAL;
    online.lastBallAt = now;
    const { x, y, z, vx, vy, vz } = this.ball;
    const s = [x, y, z, vx, vy, vz].map((v) => Number(v.toFixed(2)));
    this.hooks.send({ t: 'ball', e: { k: 'ball', round: this.match.info.round, seq: this.seq, s, ...(this.bots.has(this.toucher) ? { by: this.toucher } : {}) } });
  }

  /** Messages, sounds and resets when the match moves on. */
  private announce(): void {
    const { info } = this.match;
    const { shown } = this;
    if (info.round !== shown.round) {
      this.resetRound();
      if (info.overtime) this.hud.notice('Overtime: next goal wins', '', 2500);
    }
    if (info.phase === 'countdown') {
      const count = Math.ceil(info.phaseLeft);
      if (count !== shown.count && count > 0) {
        shown.count = count;
        this.hud.event({ type: 'count', value: count });
        this.audio.beep(440);
      }
    }
    if (info.phase === shown.phase) return;
    shown.phase = info.phase;
    if (info.phase === 'play') {
      this.hud.event({ type: 'go' });
      this.audio.beep(880, 0.5);
    } else if (info.phase === 'goal' && info.lastGoal) {
      this.goalAt = this.time;
      const { team, by } = info.lastGoal;
      const ours = team === this.team;
      this.hud.notice(`${this.nameOf(by, team)} scored`, ours ? 'faster' : 'slower', 1300);
      this.drawing.celebrate(team, this.ball);
      this.drawing.setBallVisible(false);
      this.camera.hit(30);
      this.audio.hit(12);
      for (const [i, tone] of (ours ? [660, 880, 1100, 1320] : [440, 370, 310]).entries()) this.audio.beep(tone, 0.25, i * 0.12);
    } else if (info.phase === 'over') {
      const [a, b] = info.score;
      const { leader } = this.match;
      const won = leader === this.team;
      this.hud.notice(`${leader === null ? 'Draw' : won ? 'You win' : 'You lose'} ${Math.max(a, b)}-${Math.min(a, b)}`, won ? 'faster' : 'slower', 4000);
      this.audio.beep(won ? 1320 : 260, 0.6);
    }
  }

  private nameOf(id: string | null, team: Team): string {
    if (id === null) return TEAMS[team].name;
    if (id === ME || id === this.online?.me.id) return 'You';
    if (id === BOT) return 'The bot';
    return this.online?.room.players.find((p) => p.id === id)?.name ?? TEAMS[team].name;
  }

  private begin(match: Match): void {
    this.match = match;
    this.shown = { round: 0, phase: '', count: 0 };
    this.accumulator = 0;
    this.hud.clearMessages();
  }

  /** Puts the ball and all cars back for a kick-off. */
  private resetRound(): void {
    const { online } = this;
    this.shown = { round: this.match.info.round, phase: this.match.info.phase === 'countdown' ? 'countdown' : '', count: 0 };
    this.car = online ? this.kickoffCar(online.room, online.me) : new ArenaCar(this.team, 0);
    this.previous = { ...this.car.state };
    for (const [id, bot] of this.bots) {
      const player = online?.room.players.find((p) => p.id === id);
      bot.car = online && player ? this.kickoffCar(online.room, player) : new ArenaCar(bot.team, 0);
      bot.previous = { ...bot.car.state };
      bot.rig.clear();
    }
    this.ball = createBall();
    this.previousBall = { ...this.ball };
    this.slip = { x: 0, y: 0, z: 0 };
    this.seq = 0;
    this.owner = online ? online.room.hostId : ME;
    this.lastTouch = [null, null];
    this.toucher = this.owner;
    this.goalFor = 0;
    this.goalReported = false;
    this.replay.clear();
    this.replaying = null;
    this.hud.setReplay(null);
    for (const pad of this.pads) pad.returnsIn = 0;
    this.drawing.setBallVisible(true);
    this.rig.clear();
    this.camera.snap(this.car.state);
  }

  private kickoffCar(room: RoomInfo, player: PlayerInfo): ArenaCar {
    const mates = room.players.filter((p) => p.team === player.team && p.racing);
    return new ArenaCar(player.team, Math.max(0, mates.findIndex((p) => p.id === player.id)));
  }

  private rigFor(team: Team, slot: number, look: CarLook): CarRig {
    const key = `${team}-${slot}`;
    let rig = this.rigs.get(key);
    if (!rig) {
      rig = new CarRig(this.view.scene, FLAT, false, TEAMS[team].color);
      this.rigs.set(key, rig);
    }
    rig.setLook(look, TEAMS[team].color);
    return rig;
  }

  private useRig(rig: CarRig): void {
    if (rig !== this.rig) this.rig.hide();
    this.rig = rig;
    rig.setName(null);
    rig.show();
  }
}
