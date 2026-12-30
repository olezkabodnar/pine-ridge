import { BufferAttribute, CanvasTexture, RepeatWrapping, SRGBColorSpace, type BufferGeometry, type Texture } from 'three';
import { createRandom } from '../core/math';

/** Patterns painted in code, nearly white, so the colours of the shapes show through. */

function pattern(size: number, draw: (ctx: CanvasRenderingContext2D, random: () => number, size: number) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  draw(canvas.getContext('2d')!, createRandom(size + 11), size);
  const texture = new CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

const grey = (v: number) => `rgb(${v},${v},${v})`;

function speckle(ctx: CanvasRenderingContext2D, random: () => number, size: number, count: number, low: number, high: number): void {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = grey(low + random() * (high - low));
    ctx.fillRect(random() * size, random() * size, 1 + random() * 1.5, 1 + random() * 1.5);
  }
}

/** Old asphalt: stones, patches and cracks. */
export const asphalt = (): Texture => pattern(512, (ctx, random, size) => {
  ctx.fillStyle = grey(222);
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 26; i++) {
    const [x, y, r] = [random() * size, random() * size, 25 + random() * 60];
    const light = random() < 0.5;
    // Also drawn past the edges, so the pattern repeats without seams
    for (const dx of [-size, 0, size]) {
      for (const dy of [-size, 0, size]) {
        const blot = ctx.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        blot.addColorStop(0, light ? 'rgba(246,244,238,0.3)' : 'rgba(180,180,182,0.3)');
        blot.addColorStop(1, 'rgba(210,210,210,0)');
        ctx.fillStyle = blot;
        ctx.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  }
  speckle(ctx, random, size, 15000, 180, 252);
  ctx.strokeStyle = 'rgba(105,103,100,0.5)';
  for (let i = 0; i < 6; i++) {
    let [x, y, turn] = [60 + random() * 390, 60 + random() * 390, random() * 6.3];
    ctx.lineWidth = 0.8 + random();
    ctx.beginPath();
    ctx.moveTo(x, y);
    for (let k = 0; k < 12; k++) {
      turn += (random() - 0.5) * 1.3;
      x = Math.min(size - 4, Math.max(4, x + Math.cos(turn) * 12));
      y = Math.min(size - 4, Math.max(4, y + Math.sin(turn) * 12));
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
});

/** Paving bricks of 20 by 10 cm, for a square of 1.6 m. */
export const bricks = (): Texture => pattern(256, (ctx, random, size) => {
  ctx.fillStyle = grey(168);
  ctx.fillRect(0, 0, size, size);
  const [w, h] = [size / 8, size / 16];
  for (let r = 0; r < 16; r++) {
    for (let c = 0; c < 8; c++) {
      const x = c * w + (r % 2) * (w / 2);
      ctx.fillStyle = grey(222 + random() * 33);
      ctx.fillRect(x + 1, r * h + 1, w - 2, h - 2);
      if (x + w > size) ctx.fillRect(x - size + 1, r * h + 1, w - 2, h - 2);
    }
  }
});

/** Grass, with paler and darker spots. */
export const grass = (): Texture => pattern(512, (ctx, random, size) => {
  ctx.fillStyle = grey(222);
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 16000; i++) {
    const tone = 165 + random() * 90;
    ctx.strokeStyle = `rgb(${tone},${tone},${tone * 0.92})`;
    const [x, y] = [random() * size, random() * size];
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (random() - 0.5) * 7, y + (random() - 0.5) * 9);
    ctx.stroke();
  }
});

export const concrete = (): Texture => pattern(256, (ctx, random, size) => {
  ctx.fillStyle = grey(228);
  ctx.fillRect(0, 0, size, size);
  speckle(ctx, random, size, 6000, 196, 252);
});

/** Slate or steel sheets: waves that run down the roof, 1.6 m wide. */
export const waves = (): Texture => pattern(256, (ctx, random, size) => {
  for (let x = 0; x < size; x++) {
    ctx.fillStyle = grey(212 + Math.sin((x / size) * Math.PI * 2 * 9) * 38);
    ctx.fillRect(x, 0, 1, size);
  }
  // Where one row of sheets lies over the next, and some moss
  ctx.fillStyle = 'rgba(70,70,70,0.45)';
  ctx.fillRect(0, 0, size, 3);
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = `rgba(150,150,120,${random() * 0.25})`;
    ctx.fillRect(random() * size, random() * size, 3 + random() * 9, 2 + random() * 6);
  }
});

/** Lays a pattern on walls and roofs, level with the ground. */
export function onWalls(geometry: BufferGeometry, metres: number): BufferGeometry {
  const [position, normal] = [geometry.getAttribute('position'), geometry.getAttribute('normal')];
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const [nx, nz] = [normal.getX(i), normal.getZ(i)];
    const flat = Math.hypot(nx, nz) || 1;
    uv[i * 2] = (position.getX(i) * nz - position.getZ(i) * nx) / flat / metres;
    // Along the slope, not only upwards
    uv[i * 2 + 1] = position.getY(i) / Math.max(0.35, flat) / metres;
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return geometry;
}

/** Lays a pattern over flat ground, `metres` wide, turned with `angle`. */
export function onWorld(geometry: BufferGeometry, metres: number, angle = 0): BufferGeometry {
  const position = geometry.getAttribute('position');
  const uv = new Float32Array(position.count * 2);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  for (let i = 0; i < position.count; i++) {
    const [x, z] = [position.getX(i), position.getZ(i)];
    uv[i * 2] = (x * sin + z * cos) / metres;
    uv[i * 2 + 1] = (x * cos - z * sin) / metres;
  }
  geometry.setAttribute('uv', new BufferAttribute(uv, 2));
  return geometry;
}
