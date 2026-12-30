import type { GameAudio } from '../audio/GameAudio';
import { ChaseCamera } from '../camera/ChaseCamera';
import { paintOf, type CarLook } from '../config/garage';
import type { GraphicsPreset } from '../config/graphics';
import type { View } from '../core/View';
import { localVelocity, noControls, type CarState, type Controls } from '../physics/carPhysics';
import { noDamage } from '../physics/damage';
import type { Hud, Screen } from '../ui/Hud';
import { CarRig } from '../vehicles/CarRig';
import type { Ground } from '../vehicles/CarView';
import { gearbox } from '../vehicles/gearbox';
import { STEP, VillageDrive, type DriveEvent } from './VillageDrive';
import { villageMap } from './VillageMap';
import { VILLAGE_THEME, VillageView } from './VillageView';

const FLAT: Ground = { project: () => ({ height: 0, grade: 0, tx: 0, tz: 1 }) };
const NO_DAMAGE = noDamage();
/** Close enough to a road to be told its name. */
const NEAR_ROAD = 8;

/** Driving around the village alone, with no laps and no clock. */
export class FreeRide {
  active = false;
  drive: VillageDrive | null = null;
  private drawing: VillageView | null = null;
  private rig: CarRig | null = null;
  private previous: CarState | null = null;
  private readonly camera: ChaseCamera;
  private graphics: GraphicsPreset | null = null;
  private accumulator = 0;
  private street = '';

  constructor(
    private readonly view: View,
    private readonly audio: GameAudio,
    private readonly hud: Hud,
    private readonly hooks: { look(): CarLook; showParty(dt: number): void },
  ) {
    this.camera = new ChaseCamera(view.camera);
  }

  /** The village is built the first time it is shown. */
  enter(): void {
    const map = villageMap();
    if (!this.drawing) {
      this.drawing = new VillageView(map);
      if (this.graphics) this.drawing.setGraphics(this.graphics);
      this.view.scene.add(this.drawing.group);
    }
    this.active = true;
    this.drawing.group.visible = true;
    this.view.setTheme(VILLAGE_THEME);
    this.hud.setVillage(map);
    this.refreshLook();
    this.stop();
  }

  exit(): void {
    this.active = false;
    if (this.drawing) this.drawing.group.visible = false;
    this.rig?.hide();
  }

  setGraphics(preset: GraphicsPreset): void {
    this.graphics = preset;
    this.drawing?.setGraphics(preset);
  }

  refreshLook(): void {
    if (!this.active) return;
    const look = this.hooks.look();
    const color = paintOf({ slot: 0, look });
    this.rig ??= new CarRig(this.view.scene, FLAT, false, color);
    this.rig.setLook(look, color);
  }

  /** Back to the start of the ride, behind the menu. */
  stop(): void {
    this.drive = new VillageDrive(villageMap());
    this.drive.onEvent = (e) => this.onEvent(e);
    this.previous = { ...this.drive.car };
    this.accumulator = 0;
    this.street = '';
    this.hud.setStreet('', '');
    this.hud.clearMessages();
    this.rig?.clear();
    this.camera.snap({ y: 0, heading: this.drive.car.heading });
  }

  start(): void {
    this.stop();
    this.rig?.show();
  }

  toRoad(): void {
    this.drive?.toRoad();
  }

  private onEvent(e: DriveEvent): void {
    const { drive } = this;
    if (!drive) return;
    if (e === 'splash') {
      this.audio.hit(10);
      this.hud.notice('Into the pond', 'slower', 1800);
    } else if (e === 'edge') this.hud.notice('The map ends here', '', 1800);
    else {
      // Do not slide there from where the car was
      this.previous = { ...drive.car };
      this.camera.snap({ y: 0, heading: drive.car.heading });
      this.rig?.clear();
    }
  }

  frame(dt: number, screen: Screen, input: Controls): void {
    const { drive, rig, drawing } = this;
    if (!drive || !rig || !drawing) return;
    const running = screen === 'racing';
    const controls = running ? input : noControls();
    if (running) {
      this.accumulator += dt;
      while (this.accumulator >= STEP) {
        this.accumulator -= STEP;
        this.previous = { ...drive.car };
        const impact = drive.step(controls);
        if (impact < 1.5) continue;
        this.audio.hit(impact);
        this.camera.hit(impact);
      }
    }
    const { car } = drive;
    const { forward, right } = localVelocity(car);
    const { gear, rpm } = gearbox(forward);
    const driving = running || screen === 'paused';
    rig.root.visible = driving;
    let sliding = 0;
    if (driving) {
      const eye = this.view.camera.position;
      if (running) {
        sliding = rig.update({ previous: this.previous ?? car, current: car, blend: this.accumulator / STEP, controls, damage: NO_DAMAGE, offRoad: drive.offRoad }, eye, dt);
        this.camera.follow(rig.pose, car, dt);
      }
      this.view.focusLight(rig.pose.x, 0, rig.pose.z);
      this.showStreet(drive);
      this.hud.updateDash(forward, gear, rpm, car);
      this.hud.updateVillage(rig.pose.x, rig.pose.z, rig.pose.heading);
    } else {
      this.hooks.showParty(dt);
      this.view.focusLight(car.x, 0, car.z);
    }
    drawing.update(this.view.camera.position);
    this.audio.update(rpm, controls.throttle, sliding, Math.hypot(forward, right), car.nitroActive, running);
    this.view.render(driving ? rig.root : undefined);
  }

  /** Keeps the last name while crossing a yard or a junction. */
  private showStreet({ road, car }: VillageDrive): void {
    const near = road && road.distance < road.road.half + NEAR_ROAD ? road.road : null;
    const name = near?.name ?? (near ? (near.kind === 'track' ? 'Польова дорога' : near.kind === 'main' ? 'Дорога' : 'Проїзд') : villageMap().landAt(car.x, car.z) === 'f' ? 'Ліс' : 'Без дороги');
    if (name === this.street) return;
    this.street = name;
    this.hud.setStreet(name, near ? (near.paved ? 'Asphalt' : 'Dirt road') : 'Off road');
  }
}
