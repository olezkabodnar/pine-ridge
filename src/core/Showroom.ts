import {
  CircleGeometry, Color, DirectionalLight, Fog, HemisphereLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, RingGeometry, Scene,
  type WebGLRenderer,
} from 'three';
import type { CarLook } from '../config/garage';
import { createCarModel, disposeCarModel, type CarModel } from '../vehicles/carModel';

/** A turning car in an empty room, for the garage. */
export class Showroom {
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(34, 1, 0.1, 100);
  private car: CarModel | null = null;
  private angle = 0.7;

  constructor() {
    const { scene } = this;
    scene.background = new Color(0x39414f);
    scene.fog = new Fog(0x39414f, 12, 30);
    const sun = new DirectionalLight(0xfff1dc, 3.2);
    sun.position.set(5, 8, 4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
    const rim = new DirectionalLight(0x9cc4ff, 1.4);
    rim.position.set(-6, 4, -6);
    const floor = new Mesh(new CircleGeometry(40, 48).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0x4a5262, roughness: 0.9 }));
    const plate = new Mesh(new CircleGeometry(3.1, 64).rotateX(-Math.PI / 2).translate(0, 0.01, 0), new MeshStandardMaterial({ color: 0x5d6678, roughness: 0.6 }));
    const ring = new Mesh(new RingGeometry(3.1, 3.18, 64).rotateX(-Math.PI / 2).translate(0, 0.012, 0), new MeshBasicMaterial({ color: 0xe0662b }));
    floor.receiveShadow = plate.receiveShadow = true;
    scene.add(new HemisphereLight(0xdfe9ff, 0x5a5348, 1.5), sun, rim, floor, plate, ring);
  }

  setCar(look: CarLook, color: number): void {
    if (this.car) disposeCarModel(this.car);
    this.car = createCarModel(color, look);
    this.scene.add(this.car.root);
  }

  render(renderer: WebGLRenderer, dt: number): void {
    this.angle += dt * 0.45;
    if (this.car) this.car.root.rotation.y = this.angle;
    const { camera } = this;
    const [width, height] = [window.innerWidth, window.innerHeight];
    // The menu covers the left side, so the car stands in the middle of the rest
    camera.aspect = width / Math.max(1, height);
    camera.setViewOffset(width, height, width > 800 ? -width * 0.2 : 0, 0, width, height);
    camera.position.set(0, 2.5, 9.6);
    camera.lookAt(0, 0.65, 0);
    renderer.render(this.scene, camera);
  }
}
