import {
  ACESFilmicToneMapping, BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, PCFShadowMap,
  PerspectiveCamera, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { TAG_LAYER } from '../vehicles/nameTag';
import { Mirror } from './Mirror';

const HORIZON = 0xf3cfa6;
const SUN_DIRECTION = new Vector3(-0.62, 0.55, 0.42).normalize();
const SHADOW_RANGE = 70;

/** Renderer, camera, light and sky. */
export class View {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 1, 0.4, 1800);
  readonly renderer: WebGLRenderer;
  private readonly sun = new DirectionalLight(0xffdfb0, 3.4);
  private readonly sky: Mesh;
  private readonly mirror = new Mirror();
  private mirrorFrame: HTMLElement | null = null;

  constructor(container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    container.append(this.renderer.domElement);

    this.camera.layers.enable(TAG_LAYER);
    this.scene.fog = new Fog(HORIZON, 180, 1000);
    this.scene.add(new HemisphereLight(0xbfdcf0, 0x6b7048, 1.7));

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.normalBias = 0.06;
    const box = this.sun.shadow.camera;
    box.left = box.bottom = -SHADOW_RANGE;
    box.right = box.top = SHADOW_RANGE;
    box.near = 10;
    box.far = 400;
    this.scene.add(this.sun, this.sun.target);

    this.sky = createSky();
    this.scene.add(this.sky);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  /** Keeps shadows sharp around the car. Moves in whole steps so shadow edges do not shimmer. */
  focusLight(x: number, y: number, z: number): void {
    const snap = 4;
    this.sun.target.position.set(Math.round(x / snap) * snap, Math.round(y / snap) * snap, Math.round(z / snap) * snap);
    this.sun.position.copy(this.sun.target.position).addScaledVector(SUN_DIRECTION, 200);
  }

  /** The mirror is drawn underneath this element. */
  setMirrorFrame(frame: HTMLElement): void {
    this.mirrorFrame = frame;
    this.resize();
  }

  /** Pass the car to also draw its rear-view mirror. */
  render(mirrorCar?: Object3D): void {
    this.sky.position.copy(this.camera.position);
    this.renderer.render(this.scene, this.camera);
    if (mirrorCar) this.mirror.render(this.renderer, this.scene, this.sky, mirrorCar);
  }

  private resize(): void {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    this.camera.updateProjectionMatrix();
    if (this.mirrorFrame) this.mirror.place(this.mirrorFrame.getBoundingClientRect(), this.renderer.getPixelRatio());
  }
}

function createSky(): Mesh {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new Color(0x3f86b8) },
      middle: { value: new Color(0x9cc9d6) },
      horizon: { value: new Color(HORIZON) },
      sunDirection: { value: SUN_DIRECTION },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top, middle, horizon, sunDirection;
      varying vec3 vDirection;
      void main() {
        vec3 dir = normalize(vDirection);
        vec3 color = mix(horizon, middle, smoothstep(0.02, 0.22, dir.y));
        color = mix(color, top, smoothstep(0.2, 0.75, dir.y));
        float sun = max(dot(dir, sunDirection), 0.0);
        color += vec3(1.0, 0.8, 0.5) * (pow(sun, 12.0) * 0.25 + smoothstep(0.9985, 0.999, sun) * 2.0);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new Mesh(new SphereGeometry(1500, 32, 20), material);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}
