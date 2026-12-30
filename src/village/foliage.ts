import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, MeshStandardMaterial, ShaderChunk, SRGBColorSpace, Vector3, type Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createRandom } from '../core/math';

/** Leaves are small cards with a painted twig on them. The left edge of the picture is plain, for the wood. */
const PLAIN = 0.06;
const LEAVES_FROM = 0.14;

function twig(): Texture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const random = createRandom(31);
  // See-through parts keep the colour of leaves, or the edges would turn dark
  ctx.fillStyle = 'rgba(215,220,205,0.004)';
  ctx.fillRect(0, 0, size, size);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, size * 0.12, size);
  const left = size * LEAVES_FROM;
  for (let i = 0; i < 150; i++) {
    const [turn, far] = [random() * Math.PI * 2, Math.sqrt(random()) * 0.4];
    const x = left + (size - left) * (0.5 + Math.cos(turn) * far);
    const y = size * (0.5 + Math.sin(turn) * far);
    const tone = 165 + random() * 90;
    ctx.fillStyle = `rgb(${tone},${tone},${tone * 0.94})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 7 + random() * 6, 3.5 + random() * 3, random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

let shared: MeshStandardMaterial | null = null;
export function leafMaterial(): MeshStandardMaterial {
  if (shared) return shared;
  shared = new MeshStandardMaterial({ map: twig(), alphaTest: 0.4, vertexColors: true, roughness: 0.95, side: DoubleSide });
  // Both sides of a card are lit like the outside of the crown
  shared.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>', ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', '1.0'),
    );
  };
  return shared;
}

/** Trunks and other parts without leaves, for the same material. */
export function wood(geometry: BufferGeometry): BufferGeometry {
  const count = geometry.getAttribute('position').count;
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2).map((_, i) => (i % 2 ? 0.5 : PLAIN)), 2));
  return geometry;
}

export interface Clump { x: number; y: number; z: number; radius: number; color: number; tall?: number }

/** Fills round clumps with cards of `size` metres, `each` in every clump. */
export function leaves(clumps: Clump[], each: number, size: number, seed: number, hanging = 1): BufferGeometry {
  const random = createRandom(seed);
  const [position, normal, color, uv]: number[][] = [[], [], [], []];
  const [out, side, up] = [new Vector3(), new Vector3(), new Vector3()];
  for (const { x, y, z, radius, color: hex, tall = 1 } of clumps) {
    for (let i = 0; i < each; i++) {
      // Even over the ball
      const v = 1 - (2 * (i + 0.5)) / each;
      const turn = i * 2.39996 + random();
      const flat = Math.sqrt(1 - v * v);
      out.set(Math.cos(turn) * flat, v, Math.sin(turn) * flat);
      const far = radius * (0.62 + random() * 0.38);
      const [cx, cy, cz] = [x + out.x * far, y + v * far * tall, z + out.z * far];
      side.set(random() - 0.5, (random() - 0.5) * 0.7, random() - 0.5).normalize();
      up.set(random() - 0.5, random() - 0.5, random() - 0.5).cross(side).normalize();
      if (hanging > 1) up.set((random() - 0.5) * 0.2, 1, (random() - 0.5) * 0.2);
      const half = (size * (0.8 + random() * 0.4)) / 2;
      side.multiplyScalar(half);
      up.multiplyScalar(half * hanging);
      // Darker inside and below, as in the shade
      const shade = new Color(hex).multiplyScalar(0.72 + 0.2 * (v + 1) * 0.75 + random() * 0.14);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        position.push(cx + side.x * a + up.x * b, cy + side.y * a + up.y * b, cz + side.z * a + up.z * b);
        normal.push(out.x * 0.75, out.y * 0.6 + 0.5, out.z * 0.75);
        color.push(shade.r, shade.g, shade.b);
        uv.push(LEAVES_FROM + ((a + 1) / 2) * (1 - LEAVES_FROM), (b + 1) / 2);
      }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  return g;
}

export const growing = (parts: BufferGeometry[]): BufferGeometry => mergeGeometries(parts)!;
