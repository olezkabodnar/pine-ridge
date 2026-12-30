import {
  ACESFilmicToneMapping, BackSide, Color, DirectionalLight, Fog, HemisphereLight, Mesh, PCFShadowMap,
  PerspectiveCamera, Scene, ShaderMaterial, SphereGeometry, SpotLight, Vector3, WebGLRenderer, type Object3D,
} from 'three';
import { findGraphics, pixelRatioFor, type GraphicsPreset } from '../config/graphics';
import { isTouchDevice } from '../input/device';
import type { Theme } from '../tracks/themes';
import { TAG_LAYER } from '../vehicles/nameTag';
import { Mirror } from './Mirror';

const SHADOW_RANGE = 70;

/** Renderer, camera, light and sky. */
export class View {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(60, 1, 0.4, 1800);
  readonly renderer: WebGLRenderer;
  private readonly sun = new DirectionalLight();
  private readonly sunDirection = new Vector3(0, 1, 0);
  private readonly ambient = new HemisphereLight();
  private readonly headlight = new SpotLight(0xfff0d0, 0, 110, 0.5, 0.9, 0.6);
  private readonly fog = new Fog(0xffffff);
  private readonly sky: Mesh<SphereGeometry, ShaderMaterial>;
  private readonly mirror = new Mirror();
  private mirrorFrame: HTMLElement | null = null;
  private graphics = findGraphics('high');
  private readonly phone = isTouchDevice();

  constructor(container: HTMLElement) {
    this.renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    container.append(this.renderer.domElement);

    this.camera.layers.enable(TAG_LAYER);
    this.scene.fog = this.fog;
    this.scene.add(this.ambient, this.headlight, this.headlight.target);

    this.sun.castShadow = true;
    const box = this.sun.shadow.camera;
    box.left = box.bottom = -SHADOW_RANGE;
    box.right = box.top = SHADOW_RANGE;
    box.near = 10;
    box.far = 400;
    this.scene.add(this.sun, this.sun.target);

    this.sky = createSky();
    this.scene.add(this.sky);

    this.setGraphics(this.graphics);
    window.addEventListener('resize', () => this.resize());
  }

  /** Works at any time, also during a race. */
  setGraphics(preset: GraphicsPreset): void {
    this.graphics = preset;
    const { shadow } = this.sun;
    if (shadow.mapSize.x !== preset.shadowSize) {
      shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
      // Larger shadow pixels need more distance to the surface, or it gets stripes
      shadow.normalBias = Math.max(0.06, 122 / preset.shadowSize);
      // Made again in the new size with the next frame
      shadow.map?.dispose();
      shadow.map = null;
    }
    this.mirror.every = preset.mirrorEvery;
    this.resize();
  }

  setTheme(theme: Pick<Theme, 'sky' | 'fog' | 'sun' | 'ambient' | 'night'>): void {
    const { sky, fog, sun, ambient } = theme;
    this.fog.color.set(sky.horizon);
    this.fog.near = fog.near;
    this.fog.far = fog.far;
    this.sunDirection.set(...sun.direction).normalize();
    this.sun.color.set(sun.color);
    this.sun.intensity = sun.intensity;
    this.ambient.color.set(ambient.sky);
    this.ambient.groundColor.set(ambient.ground);
    this.ambient.intensity = ambient.intensity;
    this.headlight.intensity = theme.night ? 34 : 0;
    const u = this.sky.material.uniforms;
    u.top.value.set(sky.top);
    u.middle.value.set(sky.middle);
    u.horizon.value.set(sky.horizon);
    u.sunColor.value.set(sky.sun);
    u.sunDirection.value.copy(this.sunDirection);
    u.stars.value = sky.stars;
    u.aurora.value = sky.aurora;
  }

  /** Lights the road ahead at night. Higher than real headlights, so the light spreads along the road. */
  aimHeadlight(x: number, y: number, z: number, heading: number): void {
    const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
    this.headlight.position.set(x, y + 5, z);
    this.headlight.target.position.set(x + sin * 30, y, z + cos * 30);
  }

  /** Keeps shadows sharp around the car. Moves in whole steps so shadow edges do not shimmer. */
  focusLight(x: number, y: number, z: number): void {
    const snap = 4;
    this.sun.target.position.set(Math.round(x / snap) * snap, Math.round(y / snap) * snap, Math.round(z / snap) * snap);
    this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDirection, 200);
  }

  /** The mirror is drawn underneath this element. */
  setMirrorFrame(frame: HTMLElement): void {
    this.mirrorFrame = frame;
    this.resize();
  }

  /** Pass the car to also draw its rear-view mirror. */
  render(mirrorCar?: Object3D): void {
    this.sky.position.copy(this.camera.position);
    this.sky.material.uniforms.time.value = performance.now() / 1000;
    this.renderer.render(this.scene, this.camera);
    if (mirrorCar) this.mirror.render(this.renderer, this.scene, this.sky, mirrorCar);
  }

  private resize(): void {
    this.renderer.setPixelRatio(pixelRatioFor(this.graphics, window.devicePixelRatio, this.phone));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    // Held upright, a phone would hardly show anything beside the car
    this.camera.zoom = Math.min(1, Math.max(0.6, this.camera.aspect));
    this.camera.updateProjectionMatrix();
    if (this.mirrorFrame) this.mirror.place(this.mirrorFrame.getBoundingClientRect(), this.renderer.getPixelRatio() * this.graphics.mirrorScale);
  }
}

function createSky(): Mesh<SphereGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new Color() },
      middle: { value: new Color() },
      horizon: { value: new Color() },
      sunColor: { value: new Color() },
      sunDirection: { value: new Vector3() },
      stars: { value: 0 },
      aurora: { value: 0 },
      time: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 top, middle, horizon, sunColor, sunDirection;
      uniform float stars, aurora, time;
      varying vec3 vDirection;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      // Soft curtains of light, brighter at their lower edge
      vec3 curtain(vec3 dir) {
        vec2 p = dir.xz / (dir.y + 0.18);
        float wave = sin(p.x * 1.7 + time * 0.12) * 0.5 + sin(p.x * 3.9 - time * 0.19) * 0.22;
        float d = p.y - 1.1 - wave;
        float band = smoothstep(-0.12, 0.08, d) * exp(-max(d, 0.0) * 1.7);
        float d2 = p.y + 1.5 - wave * 1.3;
        band += 0.7 * smoothstep(-0.12, 0.08, d2) * exp(-max(d2, 0.0) * 2.0);
        float rays = 0.65 + 0.35 * sin(p.x * 21.0 + sin(p.x * 7.0 + time * 0.5) * 2.0);
        vec3 tint = mix(vec3(0.12, 0.95, 0.55), vec3(0.55, 0.25, 0.95), smoothstep(0.0, 1.1, max(d, 0.0)));
        return tint * band * rays * smoothstep(0.08, 0.3, dir.y);
      }
      void main() {
        vec3 dir = normalize(vDirection);
        vec3 color = mix(horizon, middle, smoothstep(0.02, 0.22, dir.y));
        color = mix(color, top, smoothstep(0.2, 0.75, dir.y));
        float sun = max(dot(dir, sunDirection), 0.0);
        if (stars > 0.0 && dir.y > 0.05) {
          vec3 cell = floor(dir * 190.0);
          float star = step(0.9965, hash(cell)) * (1.0 - smoothstep(0.1, 0.45, length(fract(dir * 190.0) - 0.5)));
          color += star * stars * smoothstep(0.05, 0.4, dir.y) * 1.6;
        }
        if (aurora > 0.0) color += curtain(dir) * aurora;
        color += sunColor * (pow(sun, 12.0) * 0.25 + smoothstep(0.9985, 0.999, sun) * 2.0);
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
