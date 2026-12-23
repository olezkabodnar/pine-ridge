import {
  HalfFloatType, Mesh, MeshBasicMaterial, OrthographicCamera, PerspectiveCamera, PlaneGeometry, Scene, Vector3,
  WebGLRenderTarget, type Object3D, type WebGLRenderer,
} from 'three';

/** Rear-view mirror: draws the scene behind the car, flipped left to right, into part of the screen. */
export class Mirror {
  private readonly camera = new PerspectiveCamera(26, 3.6, 0.3, 1800);
  private readonly target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4 });
  private readonly screen = new Scene();
  private readonly flatCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly lookAt = new Vector3();
  /** The image is refreshed once in this many frames, which saves most of its cost. */
  every = 2;
  private frame = 0;
  private rect = { x: 0, y: 0, width: 0, height: 0 };

  constructor() {
    const quad = new PlaneGeometry(2, 2);
    const uv = quad.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const material = new MeshBasicMaterial({ map: this.target.texture, depthTest: false, depthWrite: false });
    this.screen.add(new Mesh(quad, material));
  }

  /** `rect` is in CSS pixels from the top left of the window. */
  place(rect: DOMRect, pixelRatio: number): void {
    this.rect = { x: rect.x, y: window.innerHeight - rect.bottom, width: rect.width, height: rect.height };
    this.target.setSize(Math.max(1, Math.round(rect.width * pixelRatio)), Math.max(1, Math.round(rect.height * pixelRatio)));
    this.camera.aspect = rect.width / Math.max(1, rect.height);
    this.camera.updateProjectionMatrix();
    this.frame = 0;
  }

  /** Call after the main view is drawn, so its shadows can be reused. */
  render(renderer: WebGLRenderer, scene: Scene, sky: Object3D, car: Object3D): void {
    const { x, y, width, height } = this.rect;
    if (width === 0) return;
    if (this.frame % this.every === 0) this.capture(renderer, scene, sky, car);
    this.frame++;

    renderer.autoClear = false;
    renderer.setViewport(x, y, width, height);
    renderer.render(this.screen, this.flatCamera);
    renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    renderer.autoClear = true;
  }

  private capture(renderer: WebGLRenderer, scene: Scene, sky: Object3D, car: Object3D): void {
    // Just behind the rear bumper, so the car does not block its own view
    car.updateWorldMatrix(true, false);
    car.localToWorld(this.camera.position.set(0, 1.35, -2.4));
    this.camera.lookAt(car.localToWorld(this.lookAt.set(0, 1.05, -14)));
    sky.position.copy(this.camera.position);

    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = true;
  }
}
