import type { Vector3 } from 'three';
import type { ArenaControls } from '../arena/ArenaCar';
import { ArenaMode } from '../arena/ArenaMode';
import { GameAudio } from '../audio/GameAudio';
import { ChaseCamera } from '../camera/ChaseCamera';
import { BOT_NAMES, QUICK_BOTS } from '../config/bots';
import { DEFAULT_CUP_LENGTH } from '../config/cup';
import { ARENA_ID, TEAMS } from '../config/arena';
import { VILLAGE_ID } from '../config/village';
import { botLook, loadLook, paintOf, sameLook, saveLook, type CarLook } from '../config/garage';
import { loadGraphics, saveGraphics, type GraphicsPreset } from '../config/graphics';
import { PLAYER_COLORS, RACE_LAPS, toCss } from '../config/players';
import { driftCar } from '../config/drift';
import { findTrack, TRACKS } from '../config/track';
import { Keyboard, type Action } from '../input/Keyboard';
import { Touch } from '../input/Touch';
import { itemConfig } from '../config/items';
import { ItemField, type ItemEvent, type ItemHit } from '../items/ItemField';
import { ItemView } from '../items/ItemView';
import { Opponents } from '../net/Opponents';
import { packSnapshot, type ChatLine, type PlayerInfo, type RoomInfo } from '../net/protocol';
import { RoomClient } from '../net/RoomClient';
import { localVelocity, noControls, type CarState, type Controls } from '../physics/carPhysics';
import { addImpact, isDamaged, noDamage, type Damage } from '../physics/damage';
import { loadTrackChoice, saveTrackChoice } from '../race/trackChoice';
import { loadMode, modeOf, saveMode, type Mode } from '../race/modeChoice';
import { loadBestDrift, saveBestDrift } from '../race/bestDriftStore';
import { loadBestLap, saveBestLap } from '../race/bestLapStore';
import { DriftContest } from '../race/DriftContest';
import { DriftScore, type DriftEvent } from '../race/DriftScore';
import { RaceBots, type BotState, type HostedBots } from '../race/RaceBots';
import { CarSimulation, gridPlace, STEP, type PitStatus, type StuntEvent } from '../race/Simulation';
import { rank, rankByScore } from '../race/standings';
import { COUNTDOWN, TimeTrial, type RaceEvent } from '../race/TimeTrial';
import type { TrackPath } from '../tracks/TrackPath';
import { World } from '../tracks/World';
import { formatPoints } from '../ui/format';
import { Hud, type Screen } from '../ui/Hud';
import type { ShownLine } from '../ui/Chat';
import { Hub, partyOrder, type DriftResult, type RaceSetup } from '../ui/Hub';
import { CarRig } from '../vehicles/CarRig';
import { gearbox } from '../vehicles/gearbox';
import { GarageMenu } from '../ui/GarageMenu';
import { FreeRide } from '../village/FreeRide';
import { villageMap } from '../village/VillageMap';
import { onPitch, PartyLineUp, type Place } from './PartyLineUp';
import { Showroom } from './Showroom';
import { View } from './View';

/** Longest frame that is simulated. After a longer stall the game slows down instead of jumping. */
const MAX_FRAME = 0.1;
const SEND_INTERVAL = 1 / 20;
const STANDINGS_INTERVAL = 0.25;

const HIT_NAMES: Record<ItemHit['by'], string> = { oil: 'oil slick', rocket: 'rocket', mine: 'mine', emp: 'EMP', blast: 'explosion' };

/** Smaller drifts are banked without a message. */
const MIN_SHOWN_DRIFT = 200;

/** An online race that this player is driving in. */
interface OnlineRace {
  room: RoomInfo;
  me: PlayerInfo;
  startedAt: number;
  finished: boolean;
  sendIn: number;
  standingsIn: number;
  /** Players from first to last. */
  order: PlayerInfo[];
  items: ItemField | null;
}

export class Game {
  sim: CarSimulation;
  race: TimeTrial;
  /** Only in drift mode. */
  drift: DriftScore | null = null;
  /** The bots of a drift contest without a room. */
  contest: DriftContest | null = null;
  private rivals: Pick<PlayerInfo, 'id' | 'name' | 'slot' | 'look'>[] = [];
  /** Of the last drift contest, best first, until something else is chosen. */
  private driftResults: DriftResult[] | null = null;
  private standingsIn = 0;
  /** Where driving input comes from. */
  driver: () => Controls;
  arenaDriver: () => ArenaControls;
  /** The ball game. While it is active, everything about races is hidden and stands still. */
  readonly arena: ArenaMode;
  /** Free ride in the village. While it is active, races stand still too. */
  readonly village: FreeRide;

  /** Maps that have been shown so far. */
  private readonly worlds = new Map<string, World>();
  private world: World;
  private readonly view: View;
  private readonly rigs: CarRig[] = [];
  private rig: CarRig;
  private readonly opponents: Opponents;
  private readonly itemView: ItemView;
  private readonly camera: ChaseCamera;
  private readonly audio = new GameAudio();
  private readonly hud: Hud;
  private readonly hub: Hub;
  private readonly touch: Touch;
  /** The room this player is in, whether or not a race is on. */
  private party: { room: RoomInfo; me: PlayerInfo } | null = null;
  private readonly lineUp: PartyLineUp;
  private mode = loadMode();
  /** For races, until there is a room with its own settings. */
  private setup: RaceSetup = { bots: QUICK_BOTS.count, level: QUICK_BOTS.level, cup: DEFAULT_CUP_LENGTH, items: true };
  /** On the way into a room. `start` begins the race at once. */
  private joining: { create: boolean; start: boolean } | null = null;
  private room: RoomClient | null = null;
  private online: OnlineRace | null = null;
  /** The bots of an online race or drift contest, if this player is the host. */
  private bots: HostedBots | null = null;
  private readonly garage: GarageMenu;
  private showroom: Showroom | null = null;
  private look = loadLook();
  private graphics = loadGraphics();
  /** Seat of this player. */
  private slot = 0;
  /** Where the garage was opened from. */
  private beforeGarage: Screen = 'title';
  private screen: Screen = 'title';
  private previous: CarState;
  private shownDamage: Damage | null = null;
  private shownPit: PitStatus = 'none';
  private warned = false;
  private accumulator = 0;
  private lastFrame = 0;

  constructor(viewElement: HTMLElement, hudElement: HTMLElement) {
    this.view = new View(viewElement);
    const { scene } = this.view;
    this.world = this.worldFor(loadTrackChoice());
    this.rig = this.rigFor(0, this.look);
    this.opponents = new Opponents(this.path, (player) => this.rigFor(player.slot, player.look));
    this.itemView = new ItemView(scene, this.path);
    this.camera = new ChaseCamera(this.view.camera);
    this.lineUp = new PartyLineUp(scene);

    this.hud = new Hud(hudElement, {
      pickGraphics: (preset) => this.pickGraphics(preset),
      pauseSound: () => this.toggleSound(),
      chat: (text) => this.room?.send({ t: 'chat', text }),
      resume: () => this.onAction('pause'),
      restart: () => this.onAction('restart'),
      toMenu: () => this.backToMenu(),
      endRace: () => this.room?.send({ t: 'end' }),
      leaveRace: () => this.leaveRoom(),
    });
    this.hub = new Hub(hudElement, {
      setMode: (mode) => this.pickMode(mode),
      setTrack: (id) => this.pickTrack(id),
      setSetup: (setup) => this.pickSetup(setup),
      start: () => this.startChosen(),
      garage: () => this.openGarage(),
      openRoom: () => this.joinRoom(undefined, false),
      join: (code) => this.joinRoom(code, false),
      leave: () => this.leaveRoom(),
      changeTeam: () => this.room?.send({ t: 'team' }),
      chat: (text) => this.room?.send({ t: 'chat', text }),
      graphics: (preset) => this.pickGraphics(preset),
      sound: () => this.toggleSound(),
    });
    this.garage = new GarageMenu(hudElement, { change: (look) => this.changeLook(look), close: () => this.closeGarage() });
    this.view.setMirrorFrame(this.hud.mirror);
    this.setGraphics(this.graphics);
    this.showSound();
    // Guests in a room do not start the race themselves, so any touch may switch the sound on
    this.touch = new Touch(hudElement, (action) => this.onAction(action), () => this.audio.start());
    const keyboard = new Keyboard((action) => this.onAction(action), () => this.touch.show(false));
    this.driver = () => (this.touch.active ? this.touch.read() : keyboard.read());
    this.arenaDriver = () => (this.touch.active ? this.touch.readArena() : keyboard.readArena());
    this.arena = new ArenaMode(this.view, this.audio, this.hud, {
      send: (message) => this.room?.send(message),
      soloOver: () => this.setScreen('title'),
      look: () => this.look,
      showParty: (dt) => this.lineUp.update(this.view.camera, dt),
    });
    this.village = new FreeRide(this.view, this.audio, this.hud, {
      look: () => this.look,
      showParty: (dt) => this.lineUp.update(this.view.camera, dt),
    });
    this.village.setGraphics(this.graphics);
    const pause = () => this.screen === 'racing' && !this.isOnline && this.setScreen('paused');
    window.addEventListener('blur', pause);
    // Phones that switch to another app do not always tell the page it lost focus
    document.addEventListener('visibilitychange', () => document.hidden && pause());

    this.sim = new CarSimulation(this.path);
    this.previous = { ...this.sim.car };
    this.race = this.createRace();
    this.setTrack(this.chosenTrack);
    this.hud.setItems(null);
    this.setScreen('title');
    const invite = new URLSearchParams(location.search).get('room');
    if (invite) this.hub.invite(invite);
  }

  private get isOnline(): boolean {
    return this.online !== null || this.arena.isOnline;
  }

  private get path(): TrackPath {
    return this.world.path;
  }

  start(): void {
    this.view.renderer.setAnimationLoop((now) => {
      const dt = this.lastFrame ? Math.min((now - this.lastFrame) / 1000, MAX_FRAME) : 0;
      this.lastFrame = now;
      this.frame(dt);
    });
  }

  private onAction(action: Action): void {
    const inRace = this.screen === 'racing' || this.screen === 'paused';
    if (action === 'mute') this.toggleSound();
    else if (action === 'start' && this.screen === 'title') this.startChosen();
    else if (action === 'start' && this.screen === 'paused') this.setScreen('racing');
    else if (action === 'restart' && inRace && this.village.active) this.backToRoad();
    else if (action === 'restart' && inRace && !this.isOnline) this.beginSolo();
    else if (action === 'camera' && inRace && this.arena.active) this.arena.toggleBallCam();
    else if (action === 'camera' && inRace && this.village.active) this.hud.toggleVillageMap();
    else if (action === 'item1' && this.screen === 'racing') this.useItem(0);
    else if (action === 'item2' && this.screen === 'racing') this.useItem(1);
    else if (action === 'pause' && this.screen === 'garage') this.closeGarage();
    else if (action === 'pause' && this.hub.closeSettings()) return;
    else if (action === 'pause' && inRace) this.setScreen(this.screen === 'paused' ? 'racing' : 'paused');
  }

  /** Free ride has nothing to restart, but a car can get stuck. */
  private backToRoad(): void {
    this.village.toRoad();
    this.setScreen('racing');
  }

  private beginSolo(): void {
    this.driftResults = null;
    if (this.village.active) this.village.start();
    else if (this.arena.active) this.arena.startSolo();
    else if (this.isDrift) this.beginDrift(this.setup.bots);
    else this.placeCar(new CarSimulation(this.path));
    this.setScreen('racing');
  }

  // Drift contest

  private beginDrift(bots: number): void {
    this.placeCar(new CarSimulation(this.path, bots > 0 ? gridPlace(0) : undefined, driftCar));
    if (bots === 0) return;
    this.contest = new DriftContest(this.path, RACE_LAPS, this.setup.level);
    this.rivals = Array.from({ length: bots }, (_, i) => ({ id: BOT_NAMES[i], name: BOT_NAMES[i], slot: i + 1, look: botLook(i) }));
    for (const { id, slot, look, name } of this.rivals) {
      this.contest.add(id, slot);
      const rig = this.rigFor(slot, look);
      rig.setName(name);
      rig.show();
    }
    this.standingsIn = 0;
    this.hud.setLaps(this.contest.laps);
    this.hud.setContest(true);
  }

  private endContest(): void {
    if (!this.contest) return;
    for (const { slot } of this.rivals) this.rigs[slot].hide();
    this.contest = null;
    this.rivals = [];
    this.hud.setLaps(null);
    this.hud.setRivals([]);
    this.hud.setContest(false);
  }

  private drawContest(contest: DriftContest, drift: DriftScore, eye: Vector3, dt: number): void {
    for (const { slot, previous, sim, controls } of contest.bots) {
      this.rigs[slot].update({
        previous, current: sim.car, blend: this.accumulator / STEP, controls, damage: sim.damage, offRoad: sim.offRoad, trackIndex: sim.projection.index,
      }, eye, dt);
    }
    this.hud.setRivals(contest.bots.map(({ sim }, i) => ({ x: sim.car.x, z: sim.car.z, color: toCss(paintOf(this.rivals[i])) })));
    this.standingsIn -= dt;
    if (this.standingsIn > 0) return;
    this.standingsIn = STANDINGS_INTERVAL;
    this.hud.setStandings(this.rankDrifters(contest, drift));
  }

  /** Most points first. */
  private rankDrifters(contest: DriftContest, drift: DriftScore): DriftResult[] {
    const me = { name: this.hub.playerName, color: toCss(paintOf({ slot: this.slot, look: this.look })), me: true, points: drift.total };
    const bots = this.rivals.map((r, i) => ({ name: r.name, color: toCss(paintOf(r)), me: false, points: contest.bots[i].score.total }));
    return [me, ...bots].sort((a, b) => b.points - a.points);
  }

  private finishContest(contest: DriftContest, drift: DriftScore): void {
    contest.finishRest();
    this.driftResults = this.rankDrifters(contest, drift);
    this.placeCar(new CarSimulation(this.path));
    this.setScreen('title');
  }

  // Main menu

  private get isDrift(): boolean {
    return (this.party ? modeOf(this.party.room) : this.mode) === 'drift';
  }

  /** The map to show when there is no room. */
  private get chosenTrack(): string {
    return this.mode === 'free' ? VILLAGE_ID : this.roomTrack;
  }

  /** The map for a new room. Free ride is only for one. */
  private get roomTrack(): string {
    return this.mode === 'soccer' ? ARENA_ID : (findTrack(loadTrackChoice()) ?? TRACKS[0]).id;
  }

  private pickMode(mode: Mode): void {
    this.mode = mode;
    this.driftResults = null;
    saveMode(mode);
    if (this.party) this.sendMode();
    else this.setTrack(this.chosenTrack);
    this.refreshMenu();
  }

  private sendMode(): void {
    this.room?.send({ t: 'drift', on: this.mode === 'drift' });
    this.room?.send({ t: 'track', id: this.roomTrack });
  }

  private pickTrack(id: string): void {
    saveTrackChoice(id);
    this.driftResults = null;
    if (this.party) this.room?.send({ t: 'track', id });
    else this.setTrack(id);
    this.refreshMenu();
  }

  private pickSetup(setup: RaceSetup): void {
    this.setup = setup;
    if (this.party) this.sendSetup(setup);
    else this.refreshMenu();
  }

  private sendSetup({ bots, level, cup, items }: RaceSetup): void {
    this.room?.send({ t: 'bots', count: bots, level });
    this.room?.send({ t: 'cup', rounds: cup });
    this.room?.send({ t: 'items', on: items });
  }

  private startChosen(): void {
    if (this.joining) return;
    if (this.touch.active) this.touch.goFullscreen();
    if (this.party) this.room?.send({ t: 'start' });
    else if (this.mode === 'race') this.joinRoom(undefined, true);
    else this.beginSolo();
  }

  /** Leaves a solo race. */
  private backToMenu(): void {
    if (this.village.active) this.village.stop();
    else if (this.arena.active) this.arena.stop();
    else this.placeCar(new CarSimulation(this.path));
    this.setScreen('title');
  }

  private pickGraphics(preset: GraphicsPreset): void {
    saveGraphics(preset);
    this.setGraphics(preset);
  }

  private toggleSound(): void {
    this.audio.toggleMute();
    this.showSound();
    if (this.screen === 'racing') this.hud.notice(this.audio.muted ? 'Sound off' : 'Sound on');
  }

  private showSound(): void {
    this.hud.setSound(this.audio.muted);
    this.hub.setSound(this.audio.muted);
  }

  /** Brings the menu, and the cars behind it, up to date. */
  private refreshMenu(): void {
    const { party, setup } = this;
    const { id, sectors } = this.path.config;
    const inArena = this.arena.active;
    this.hub.show({
      mode: party ? modeOf(party.room) : this.mode,
      trackId: id, best: loadBestLap(id, sectors)?.time, bestDrift: loadBestDrift(id), driftResults: this.driftResults, setup, joining: this.joining !== null, party,
    });
    if (this.isOnline) return;
    const paint = (p: Pick<PlayerInfo, 'slot' | 'look' | 'team'>) => (inArena ? TEAMS[p.team].color : paintOf(p));
    const members = party
      ? partyOrder(party.room, party.me).map((p) => (p.id === party.me.id ? { ...p, look: this.look } : p))
          .map((p) => ({ id: p.id === party.me.id ? 'me' : p.id, look: p.look, color: paint(p), name: p.id === party.me.id ? null : p.name }))
      : [{ id: 'me', look: this.look, color: paint({ slot: this.slot, look: this.look, team: 0 }), name: null }];
    this.lineUp.set(members, inArena ? onPitch : this.village.active ? inVillage : this.path);
  }

  /** Resets everything for a new race with this car. */
  private placeCar(sim: CarSimulation): void {
    this.endContest();
    this.sim = sim;
    sim.onStunt = (e) => this.onStunt(e);
    this.previous = { ...sim.car };
    this.race = this.createRace();
    this.drift = this.isDrift ? new DriftScore(this.race.progress, loadBestDrift(this.path.config.id)) : null;
    this.accumulator = 0;
    this.rig.clear();
    this.hud.clearMessages();
    this.camera.snap({ ...sim.car, y: sim.projection.height });
  }

  // Garage

  private openGarage(): void {
    this.beforeGarage = this.screen;
    this.setScreen('garage');
    this.changeLook(this.look);
  }

  private changeLook(look: CarLook): void {
    this.look = look;
    saveLook(look);
    this.garage.show(look);
    this.showroom ??= new Showroom();
    this.showroom.setCar(look, paintOf({ slot: this.slot, look }));
  }

  private closeGarage(): void {
    this.room?.send({ t: 'look', look: this.look });
    this.useSlot(this.slot);
    this.arena.refreshLook();
    this.village.refreshLook();
    this.setScreen(this.beforeGarage);
  }

  // Online rooms

  /** Without a code, this makes a new room. */
  private joinRoom(code: string | undefined, start: boolean): void {
    if (this.joining || this.party) return;
    this.driftResults = null;
    this.joining = { create: code === undefined, start };
    this.hub.setProblem('');
    this.refreshMenu();
    this.room = new RoomClient(this.hub.playerName, code, this.look, {
      onRoom: (room, me) => this.onRoom(room, me),
      onStart: (room, me) => this.beginOnline(room, me),
      onState: (id, packed) => (this.arena.isOnline ? this.arena.receiveState(id, packed, performance.now()) : this.opponents.receive(id, packed, performance.now())),
      onBall: (id, event) => this.arena.receiveBall(id, event),
      onItem: (id, event) => {
        this.onItemEvent(id, event);
        this.bots?.receive?.(event, id);
      },
      onChat: (lines) => this.onChat(lines),
      onEnd: (reason) => {
        this.leaveRoom();
        this.hub.setProblem(reason);
      },
    });
  }

  private onRoom(room: RoomInfo, me: PlayerInfo): void {
    if (this.party) this.announce(this.party.room, room);
    this.party = { room, me };
    const { joining } = this;
    if (joining) {
      this.joining = null;
      this.useSlot(me.slot);
      history.replaceState(null, '', `?room=${room.code}`);
      if (joining.create) {
        this.sendMode();
        // Friends come first: only somebody who chose to race bots gets them
        this.sendSetup(this.mode === 'race' || this.mode === 'drift' ? this.setup : { ...this.setup, bots: 0 });
        if (joining.start) this.room?.send({ t: 'start' });
      }
      if (this.screen === 'garage') this.beforeGarage = 'lobby';
      else this.setScreen('lobby');
    }
    // The seat may be another one than before, or a change may have come too late for the last race
    if (room.phase !== 'racing' && this.screen !== 'garage' && !sameLook(me.look, this.look)) this.room?.send({ t: 'look', look: this.look });
    if (!this.isOnline) this.setTrack(room.trackId);
    this.refreshMenu();
    this.hud.setHost(room.hostId === me.id);
    if (this.arena.isOnline) {
      this.arena.updateRoom(room, me);
      if (room.phase !== 'racing') {
        this.arena.stop();
        this.setScreen('lobby');
      }
    }
    if (!this.online) return;
    Object.assign(this.online, { room, me });
    this.opponents.refresh(room.players);
    this.takeOverBots(this.online);
    if (room.phase !== 'racing') this.endOnlineRace();
  }

  /** Tells who came and went. */
  private announce(before: RoomInfo, after: RoomInfo): void {
    const missing = (from: RoomInfo, other: RoomInfo) => from.players.filter((p) => !p.bot && !other.players.some((o) => o.id === p.id));
    for (const p of missing(after, before)) this.addLine({ name: null, color: '', text: `${p.name} joined` });
    for (const p of missing(before, after)) this.addLine({ name: null, color: '', text: `${p.name} left` });
  }

  private onChat(lines: ChatLine[]): void {
    for (const { id, name, text } of lines) {
      const player = this.party?.room.players.find((p) => p.id === id);
      const color = !player ? '#8a909c' : this.arena.active ? TEAMS[player.team].css : toCss(paintOf(player));
      this.addLine({ name, color, text });
      if (id !== this.party?.me.id) this.audio.beep(740, 0.08);
    }
  }

  private addLine(line: ShownLine): void {
    this.hub.chat.add(line);
    this.hud.chat.add(line);
    this.hud.chatToast(line);
  }

  private beginOnline(room: RoomInfo, me: PlayerInfo): void {
    this.setTrack(room.trackId);
    if (this.arena.active) {
      this.arena.startOnline(room, me);
      return this.setScreen('racing');
    }
    this.online = { room, me, startedAt: performance.now(), finished: false, sendIn: 0, standingsIn: 0, order: [me], items: room.items && !room.drift ? new ItemField(this.path, me.id) : null };
    this.opponents.begin(room.players.filter((p) => p.id !== me.id));
    this.takeOverBots(this.online);
    this.placeCar(new CarSimulation(this.path, gridPlace(me.slot), room.drift ? driftCar : undefined));
    this.hud.setLaps(room.laps);
    this.hud.setItems(this.online.items?.held ?? null);
    this.setScreen('racing');
  }

  /** The host drives the bots. If the host leaves, the next one goes on from where they are. */
  private takeOverBots(online: OnlineRace): void {
    const { room, me } = online;
    if (room.hostId !== me.id || room.phase !== 'racing') return;
    const players = room.players.filter((p) => p.bot && p.racing);
    if (this.bots) return this.bots.keep(new Set(players.map((p) => p.id)));
    if (players.length === 0) return;
    this.bots = room.drift
      ? new DriftContest(this.path, room.laps, room.bots.level, ({ id, score }) => this.room?.send({ t: 'finish', time: this.raceTime(online), score: score.total, bot: id }))
      : new RaceBots(this.path, room.laps, room.bots.level, room.items, {
        onItem: (id, event) => {
          this.room?.send({ t: 'item', e: event, bot: id });
          this.onItemEvent(id, event);
        },
        onFinish: (id) => this.room?.send({ t: 'finish', time: this.raceTime(online), bot: id }),
      });
    for (const p of players) if (p.finish === null) this.bots.add(p.id, p.slot, this.stateOf(p.id));
  }

  /** Where a bot is now, if it was already driving. */
  private stateOf(id: string): BotState | undefined {
    const state = this.opponents.handOver(id, performance.now());
    return state ? { ...state, clock: this.sim.clock } : undefined;
  }

  private stepBots(online: OnlineRace, bots: HostedBots, now: number): void {
    const own = new Set(bots.bots.map((b) => b.id));
    const humans = this.opponents.solid(now, own);
    if (!online.finished) humans.push(this.sim.car);
    bots.step(STEP, humans, online.order.filter((p) => p.finish === null).map((p) => p.id));
  }

  /** Shares the bots with the other players, and with our own list of opponents. */
  private sendBots(online: OnlineRace, bots: HostedBots): void {
    const now = performance.now();
    const states = bots.bots.map(({ id, sim, controls, progress, score }): [string, number[]] => [id, packSnapshot({
      time: now, car: sim.shared, offRoad: sim.offRoad, damage: sim.damage, progress, score: score?.total, controls: { braking: controls.brake > 0, handbrake: controls.handbrake },
    })]);
    for (const [id, packed] of states) this.opponents.receive(id, packed, now);
    this.room?.send({ t: 'botStates', s: states });

    // Nobody should have to wait for bots: once all players are in, the rest get the time they were heading for
    if (online.room.players.some((p) => p.racing && !p.bot && p.finish === null)) return;
    if (bots.finishRest) return bots.finishRest();
    const time = this.raceTime(online);
    for (const bot of bots.bots) {
      if (bot.finished) continue;
      bot.finished = true;
      const left = online.room.laps * this.path.length - bot.progress;
      this.room?.send({ t: 'finish', time: time + left / Math.max(15, bot.progress / time), bot: bot.id });
    }
  }

  /** Real time, because the simulation can run slow in a hidden tab. */
  private raceTime(online: OnlineRace): number {
    return (performance.now() - online.startedAt) / 1000 - COUNTDOWN;
  }

  private finishOnlineRace(online: OnlineRace): void {
    online.finished = true;
    this.hud.setWarning('');
    this.room?.send({ t: 'finish', time: this.raceTime(online), score: this.drift?.total });
    this.setScreen('lobby');
  }

  private endOnlineRace(): void {
    this.online = null;
    this.bots = null;
    this.opponents.clear();
    this.hud.setLaps(null);
    this.hud.setRivals([]);
    this.hud.setItems(null);
    this.hud.setWarning('');
    this.itemView.hide();
    this.placeCar(new CarSimulation(this.path));
    this.setScreen('lobby');
  }

  private leaveRoom(): void {
    this.joining = null;
    this.room?.leave();
    this.room = this.party = null;
    this.hub.chat.clear();
    this.hud.chat.clear();
    if (this.online) this.endOnlineRace();
    this.arena.stop();
    this.useSlot(0);
    this.setTrack(this.chosenTrack);
    history.replaceState(null, '', location.pathname);
    this.setScreen('title');
  }

  private updateOnline(online: OnlineRace, controls: Controls, dt: number): void {
    const { sim } = this;
    online.sendIn -= dt;
    if (online.sendIn <= 0) {
      online.sendIn = SEND_INTERVAL;
      const s = packSnapshot({
        time: performance.now(), car: sim.shared, offRoad: sim.offRoad, damage: sim.damage, progress: this.race.progress, score: this.drift?.total,
        controls: { braking: controls.brake > 0, handbrake: controls.handbrake },
      });
      this.room?.send({ t: 'state', s });
      if (this.bots) this.sendBots(online, this.bots);
    }

    const rivals = this.opponents.list();
    this.hud.setRivals(rivals.map((r) => ({ x: r.x, z: r.z, color: toCss(paintOf(r.player)) })));
    online.standingsIn -= dt;
    if (online.standingsIn > 0) return;
    online.standingsIn = STANDINGS_INTERVAL;
    const { drift } = this;
    const entries = [{ player: online.me, progress: this.race.progress, score: drift?.total ?? 0 }, ...rivals];
    const order = drift ? rankByScore(entries) : rank(entries.map((r) => ({ ...r, finish: r.player.finish })));
    online.order = order.map((o) => o.player);
    this.hud.setStandings(order.map(({ player, score }) => ({
      name: player.name, color: toCss(paintOf(player)), me: player.id === online.me.id, points: drift ? score : undefined,
    })));
  }

  // Items

  private stepItems(online: OnlineRace): void {
    const { items, order, me } = online;
    if (!items) return;
    const { car } = this.sim;
    if (online.finished) return items.advance(STEP);
    const place = order.findIndex((p) => p.id === me.id);
    const rank = order.length > 1 ? place / (order.length - 1) : 0.5;
    const { events, picked, hit } = items.step(STEP, car, this.race.progress, rank);
    for (const e of events) this.shareItem(online, e);
    if (picked.length) {
      this.hud.setItems(items.held);
      this.audio.beep(740, 0.1);
      this.audio.beep(1110, 0.18, 0.08);
      if (picked.length > 1) this.audio.beep(1480, 0.2, 0.16);
    }
    if (!hit) return;
    const name = HIT_NAMES[hit.by];
    if (hit.blocked) this.hud.notice(`Blocked the ${name}`, 'faster', 1600);
    else {
      const who = order.find((p) => p.id === hit.owner)?.name;
      const own = hit.by === 'blast' ? 'The red box blew up' : `You hit your own ${name}`;
      this.hud.notice(hit.owner === me.id ? own : `Hit by ${who ? `${who}'s` : 'a'} ${name}`, 'slower', 2000);
      this.camera.hit(hit.by === 'emp' ? 5 : 12);
      // Rockets come from behind. Mines and boxes are driven into.
      this.sim.damage = addImpact(this.sim.damage, itemConfig.impact[hit.by], hit.by === 'rocket' ? -1 : 1, 0);
    }
    this.audio.hit(hit.blocked ? 4 : 12);
    if (hit.by !== 'oil' && hit.by !== 'emp') this.itemView.burst(car.x, this.sim.projection.height, car.z);
  }

  private useItem(slot: number): void {
    const { online, race } = this;
    if (!online?.items?.held[slot] || online.finished || !race.running) return;
    const { held } = online.items;
    const item = held[slot];
    if (item === 'repair' && !isDamaged(this.sim.damage)) return this.hud.notice('Nothing to repair');
    const place = online.order.findIndex((p) => p.id === online.me.id);
    const ahead = online.order.slice(0, Math.max(0, place)).filter((p) => p.finish === null).at(-1);
    const event = online.items.use(slot, this.sim.car, race.progress, this.sim.projection.lateral, ahead?.id ?? null);
    // Still held if it could not be used, for example while spinning
    if (held[slot] === item) return;
    if (item === 'repair') this.sim.damage = noDamage();
    this.hud.setItems(held);
    this.audio.beep(520, 0.12);
    if (event) this.shareItem(online, event);
  }

  private shareItem(online: OnlineRace, e: ItemEvent): void {
    this.room?.send({ t: 'item', e });
    this.bots?.receive?.(e, online.me.id);
  }

  private onItemEvent(from: string, event: ItemEvent): void {
    const { online } = this;
    if (!online?.items) return;
    if (event.k === 'box' && event.blast) {
      const box = online.items.boxes[event.i];
      if (box) this.itemView.burst(box.x, box.y, box.z);
    }
    if (event.k === 'emp') this.audio.beep(180, 0.35);
    if (event.k === 'gone') {
      const { rockets, traps, pulses } = online.items;
      const trap = traps.get(event.id);
      const explodes = rockets.has(event.id) || trap?.kind === 'mine';
      const owner = (rockets.get(event.id) ?? trap ?? pulses.get(event.id))?.owner;
      const victim = this.opponents.list().find((o) => o.player.id === from);
      if (victim && explodes) this.itemView.burst(victim.x, this.path.project(victim.x, victim.z).height, victim.z);
      if (victim && owner === online.me.id && !online.finished) {
        const { name } = victim.player;
        this.hud.notice(event.hit ? `You hit ${name}` : `${name} blocked it`, event.hit ? 'faster' : '', 1600);
      }
    }
    online.items.receive(event, from);
  }

  private drawItems(online: OnlineRace, dt: number): void {
    const { items, me } = online;
    if (!items) return;
    const cars = new Map(this.opponents.list().map((o) => [o.player.id, o]));
    const mine = { x: this.rig.pose.x, z: this.rig.pose.z, progress: this.race.progress };
    this.itemView.update(items, (id) => (id === me.id ? mine : (cars.get(id) ?? null)), this.view.camera.position, dt);
    const warn = items.threatened && !online.finished;
    if (warn && !this.warned) this.audio.beep(1250, 0.3);
    this.warned = warn;
    this.hud.setWarning(warn ? 'Rocket incoming' : '');
  }

  // Shared by solo and online

  private setGraphics(preset: GraphicsPreset): void {
    this.graphics = preset;
    this.view.setGraphics(preset);
    // Not there yet when the game starts
    this.village?.setGraphics(preset);
    for (const world of this.worlds.values()) world.setGraphics(preset);
    this.hud.setGraphics(preset);
    this.hub.setGraphics(preset);
  }

  /** Builds a map the first time it is needed. */
  private worldFor(id: string): World {
    const config = findTrack(id) ?? TRACKS[0];
    let world = this.worlds.get(config.id);
    if (!world) {
      world = new World(config);
      world.group.visible = false;
      world.setGraphics(this.graphics);
      this.worlds.set(config.id, world);
      this.view.scene.add(world.group);
    }
    return world;
  }

  /** Switches to another map and puts the car on its grid. */
  private setTrack(id: string): void {
    if (id === VILLAGE_ID) {
      if (this.village.active) return;
      if (this.arena.active) this.arena.exit();
      this.world.group.visible = false;
      this.rig.hide();
      return this.village.enter();
    }
    if (this.village.active) {
      this.village.exit();
      if (id !== ARENA_ID) this.rig.show();
    }
    if (id === ARENA_ID) {
      if (this.arena.active) return;
      this.world.group.visible = false;
      this.rig.hide();
      this.arena.enter();
      return this.hud.setArena();
    }
    if (this.arena.active) {
      this.arena.exit();
      this.rig.show();
    }
    const world = this.worldFor(id);
    if (world === this.world && world.group.visible) return;
    this.world.group.visible = false;
    this.world = world;
    world.group.visible = true;
    this.view.setTheme(world.theme);
    for (const rig of this.rigs) rig?.setTrack(world.path, world.theme.night);
    this.opponents.path = world.path;
    this.itemView.path = world.path;
    this.hud.setTrack(world.path);
    this.placeCar(new CarSimulation(world.path));
  }

  private rigFor(slot: number, look: CarLook): CarRig {
    const rig = (this.rigs[slot] ??= new CarRig(this.view.scene, this.path, this.world.theme.night, PLAYER_COLORS[slot]));
    rig.setLook(look, paintOf({ slot, look }));
    return rig;
  }

  /** Switches to the car in this seat's colour. */
  private useSlot(slot: number): void {
    this.slot = slot;
    const rig = this.rigFor(slot, this.look);
    if (rig !== this.rig) this.rig.hide();
    this.rig = rig;
    rig.setName(null);
    if (!this.arena.active && !this.village.active) rig.show();
  }

  private createRace(): TimeTrial {
    const { id, sectors } = this.path.config;
    // Items make laps faster or slower, so online laps are kept apart from the time trial.
    const best = this.online ? null : loadBestLap(id, sectors);
    const race = new TimeTrial(this.path.length, sectors, this.sim.projection.distance, best);
    this.hud.setBest(race.best?.time);
    return race;
  }

  private setScreen(screen: Screen): void {
    this.screen = screen;
    this.hud.show(screen, this.isOnline);
    this.hub.closeSettings();
    if (screen === 'title' || screen === 'lobby') {
      this.refreshMenu();
      this.hub.chat.toEnd();
    }
    if (screen !== 'racing') return;
    this.audio.start();
    // A focused text box would swallow the driving keys
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }

  private readControls(): Controls {
    if (this.online?.finished) return { ...noControls(), brake: localVelocity(this.sim.car).forward > 1 ? 0.6 : 0 };
    return this.screen === 'racing' ? this.driver() : noControls();
  }

  private frame(dt: number): void {
    if (this.screen === 'garage') return this.showroom?.render(this.view.renderer, dt);
    const inMenu = (this.screen === 'title' || this.screen === 'lobby') && !this.isOnline;
    this.lineUp.visible = inMenu;
    if (this.village.active) return this.village.frame(dt, this.screen, this.driver());
    if (this.arena.active) return this.arena.frame(dt, this.screen, this.arenaDriver());
    this.rig.root.visible = !inMenu;
    const now = performance.now();
    const online = this.online;
    // An online race goes on behind the menus.
    const running = this.screen === 'racing' || online !== null;
    const controls = this.readControls();

    if (running) {
      const others = online && !online.finished ? this.opponents.solid(now) : (this.contest?.solid ?? []);
      this.accumulator += dt;
      // Real time, so lava bombs land at the same moment for everyone
      if (online && this.race.running) {
        const time = Math.max(0, this.raceTime(online));
        this.sim.clock = time;
        for (const bot of this.bots?.bots ?? []) bot.sim.clock = time;
      }
      while (this.accumulator >= STEP) {
        this.accumulator -= STEP;
        this.previous = { ...this.sim.car };
        const under = this.sim.sunkFor > 0;
        const impact = this.race.running ? this.sim.step(controls, others) : 0;
        this.onImpact(impact);
        // Back on the road: do not slide there from the water
        if (under && this.sim.sunkFor === 0) this.returnToRoad();
        for (const e of this.race.update(STEP, this.sim.projection.distance)) this.onRaceEvent(e);
        if (this.drift && this.race.running && !online?.finished) this.onDrift(this.drift.step(STEP, this.sim.car, this.race.progress, this.sim.canDrift, this.sim.railImpact));
        if (this.race.running) this.contest?.step(STEP, [this.sim.car]);
        if (online && this.race.running) {
          this.stepItems(online);
          if (this.bots) this.stepBots(online, this.bots, now);
        }
      }
    }

    const { sim, race } = this;
    if (sim.damage !== this.shownDamage) {
      this.shownDamage = sim.damage;
      this.hud.setDamage(sim.damage);
    }
    if (sim.pitStatus !== this.shownPit) {
      if (this.shownPit === 'repairing' && !isDamaged(sim.damage) && running) this.audio.beep(990, 0.3);
      this.shownPit = sim.pitStatus;
      this.hud.setPit(sim.pitStatus);
    }

    const { car } = sim;
    const { forward, right } = localVelocity(car);
    const { gear, rpm } = gearbox(forward);
    // Let the player rev the engine on the grid
    const shownRpm = race.running ? rpm : controls.throttle * 0.7;
    let sliding = 0;

    if (this.screen !== 'paused' || online) {
      const eye = this.view.camera.position;
      sliding = this.rig.update(
        {
          previous: this.previous, current: car, blend: this.accumulator / STEP, controls,
          damage: sim.damage, offRoad: sim.offRoad, trackIndex: sim.projection.index,
        },
        eye,
        dt,
      );
      const { pose } = this.rig;
      if (this.contest && this.drift) this.drawContest(this.contest, this.drift, eye, dt);
      if (online) {
        this.opponents.update(now, eye, dt);
        this.updateOnline(online, controls, dt);
        this.drawItems(online, dt);
      }
      if (this.screen === 'racing' || this.screen === 'paused') this.camera.follow(pose, car, dt);
      else if (inMenu) this.lineUp.update(this.view.camera, dt);
      else this.camera.showcase(pose, dt);
      this.world.update(dt, sim.clock);
      this.view.focusLight(pose.x, pose.y, pose.z);
      this.view.aimHeadlight(pose.x, pose.y, pose.z, pose.heading);
      this.hud.update(race, car, forward, gear, shownRpm, pose, this.drift);
    }
    this.audio.update(shownRpm, controls.throttle, sliding, Math.hypot(forward, right), car.nitroActive, running);
    const showMirror = this.screen === 'racing' || this.screen === 'paused';
    this.view.render(showMirror ? this.rig.root : undefined);
  }

  private onImpact(impact: number): void {
    if (impact < 1.5) return;
    this.audio.hit(impact);
    this.camera.hit(impact);
  }

  private returnToRoad(): void {
    this.previous = { ...this.sim.car };
    this.camera.snap({ ...this.sim.car, y: this.sim.projection.height });
  }

  private onDrift(e: DriftEvent | null): void {
    if (!e || e.points < MIN_SHOWN_DRIFT) return;
    if (e.type === 'lost') return this.hud.notice(`Drift lost: ${formatPoints(e.points)}`, 'slower', 1600);
    this.hud.notice(`Drift +${formatPoints(e.points)}`, 'faster', 1600);
    this.audio.beep(880, 0.15);
  }

  private finishDriftLap(drift: DriftScore, lap: number): void {
    const { score, isBest } = drift.finishLap();
    this.hud.notice(`${isBest ? 'New best score' : `Lap ${lap}`}: ${formatPoints(score)}`, isBest ? 'faster' : '', 4500);
    if (isBest) saveBestDrift(this.path.config.id, score);
    if (this.contest && lap >= this.contest.laps) this.finishContest(this.contest, drift);
    if (this.online && lap >= this.online.room.laps) this.finishOnlineRace(this.online);
  }

  private onStunt(e: StuntEvent): void {
    const { car, projection } = this.sim;
    // The message about the fall says enough
    if (e === 'sharks' || e === 'lava' || e === 'fall') this.drift?.drop();
    if (e === 'boost') {
      this.audio.beep(330, 0.18);
      this.audio.beep(660, 0.25, 0.06);
    } else if (e === 'land') this.onImpact(3);
    else if (e === 'sharks' || e === 'lava') {
      this.world.splash(car.x, car.z, e);
      this.audio.hit(14);
      this.hud.notice(e === 'sharks' ? 'Shark snack! You need more speed' : 'Too hot! You need more speed', 'slower', 2200);
    } else if (e === 'fall') {
      this.audio.hit(14);
      this.hud.notice('Too slow for the loop', 'slower', 2000);
    } else if (e === 'bomb') {
      this.audio.hit(12);
      this.camera.hit(12);
      this.world.splash(car.x, car.z, 'lava', projection.height + 0.5);
      this.hud.notice('Hit by a lava bomb', 'slower', 1800);
    }
  }

  private onRaceEvent(e: RaceEvent): void {
    const { online } = this;
    if (online?.finished) return;
    if (this.drift && e.type === 'split') return;
    if (this.drift && e.type === 'lap') {
      this.audio.beep(660, 0.15);
      this.audio.beep(990, 0.3, 0.12);
      return this.finishDriftLap(this.drift, e.lap);
    }
    this.hud.event(e);
    if (e.type === 'count') this.audio.beep(440);
    else if (e.type === 'go') this.audio.beep(880, 0.5);
    else if (e.type === 'split') this.audio.beep(660, 0.12);
    else {
      this.audio.beep(660, 0.15);
      this.audio.beep(990, 0.3, 0.12);
      if (e.isBest && this.race.best) {
        if (!online) saveBestLap(this.path.config.id, this.race.best);
        this.hud.setBest(this.race.best.time);
      }
      if (online && e.lap >= online.room.laps) this.finishOnlineRace(online);
    }
  }
}

/** On the road where free ride starts. */
function inVillage(i: number): Place {
  const { x, z, heading } = villageMap().start;
  return { x: x - Math.sin(heading) * i * 6, y: 0, z: z - Math.cos(heading) * i * 6, heading };
}
