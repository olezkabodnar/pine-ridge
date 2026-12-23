import { Color, Mesh, MeshStandardMaterial } from 'three';
import { MeshBuilder } from '../core/geometry';
import { createRandom, lerp, smoothstep } from '../core/math';
import type { Stunts } from '../config/stunts';
import { THEMES } from './themes';
import type { TrackPath } from './TrackPath';

const CELL = 11;
const MARGIN = 420;

export interface Terrain {
  mesh: Mesh;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  heightAt(x: number, z: number): number;
  distanceToTrack(x: number, z: number): number;
}

function hills(x: number, z: number): number {
  return (
    Math.sin(x * 0.013 + 1.3) * Math.cos(z * 0.011) * 7 +
    Math.sin(x * 0.031 - z * 0.023) * 3.5 +
    Math.cos(x * 0.052 + z * 0.047 + 2) * 1.6
  );
}

function ridges(x: number, z: number): number {
  const a = 1 - Math.abs(Math.sin(x * 0.0085 + z * 0.004 + 0.6));
  const b = 1 - Math.abs(Math.sin(z * 0.0105 - x * 0.005 + 1.9));
  return a * 75 + b * 60 + Math.abs(Math.sin(x * 0.04) * Math.cos(z * 0.037)) * 16;
}

export function createTerrain(path: TrackPath): Terrain {
  const { land } = THEMES[path.config.theme];
  const coarse = path.samples.filter((_, i) => i % 3 === 0);

  /** Distance to the track, and the height of the track nearby. */
  const nearTrack = (x: number, z: number) => {
    let nearest = Infinity;
    let sum = 0;
    let weights = 0;
    for (const s of coarse) {
      const d2 = (s.x - x) ** 2 + (s.z - z) ** 2;
      const w = 1 / (d2 + 4) ** 2;
      nearest = Math.min(nearest, d2);
      sum += s.base * w;
      weights += w;
    }
    return { distance: Math.sqrt(nearest), height: sum / weights };
  };

  const { stunts } = path.config;
  /** An island in the sea, with a volcano, and pools under the jumps. */
  const islandHeight = (x: number, z: number, volcano: Stunts['volcano']) => {
    const t = nearTrack(x, z);
    const land = t.height - 1.3 + Math.max(0, 4 + hills(x, z) * 0.7) * smoothstep(27, 60, t.distance);
    let height = lerp(land, -14, smoothstep(72, 150, t.distance));
    for (const gap of path.gaps) {
      const p = path.pointAt((gap.from + gap.to) / 2, 0);
      const [dx, dz] = [x - p.x, z - p.z];
      const along = Math.abs(dx * p.tx + dz * p.tz);
      const across = Math.abs(dx * p.tz - dz * p.tx);
      const half = (gap.to - gap.from) / 2;
      const wide = gap.over === 'sharks' ? 120 : 34;
      height = lerp(-9, height, Math.max(smoothstep(half - 1, half + 13, along), smoothstep(wide, wide + 16, across)));
    }
    const { radius, crater } = volcano;
    const d = Math.hypot(x - volcano.x, z - volcano.z);
    if (d > radius) return height;
    const ridge = 1 + Math.sin(Math.atan2(z - volcano.z, x - volcano.x) * 9) * 0.05;
    const cone = volcano.height * ((radius - Math.max(d, crater)) / (radius - crater)) ** 1.55 * ridge;
    // Hollow at the top
    return Math.max(height, cone - 4 - 16 * (1 - smoothstep(0, crater, d)));
  };

  const sampleHeight = (x: number, z: number) => {
    if (stunts) return islandHeight(x, z, stunts.volcano);
    const t = nearTrack(x, z);
    const wild = t.height + (5 + hills(x, z)) * land.hills + ridges(x, z) * land.mountains * smoothstep(110, 420, t.distance);
    return lerp(t.height - 1.3, wild, smoothstep(26, 95, t.distance));
  };

  const xs = path.samples.map((s) => s.x);
  const zs = path.samples.map((s) => s.z);
  const bounds = {
    minX: Math.min(...xs) - MARGIN, maxX: Math.max(...xs) + MARGIN,
    minZ: Math.min(...zs) - MARGIN, maxZ: Math.max(...zs) + MARGIN,
  };
  const cols = Math.ceil((bounds.maxX - bounds.minX) / CELL);
  const rows = Math.ceil((bounds.maxZ - bounds.minZ) / CELL);
  const heights = new Float32Array((cols + 1) * (rows + 1));
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      heights[r * (cols + 1) + c] = sampleHeight(bounds.minX + c * CELL, bounds.minZ + r * CELL);
    }
  }

  const random = createRandom(21);
  const palette = { low: new Color(land.low), high: new Color(land.high), rock: new Color(land.rock), peak: new Color(land.peak) };
  const mesh = new MeshBuilder();
  const corner = (c: number, r: number) => [bounds.minX + c * CELL, heights[r * (cols + 1) + c], bounds.minZ + r * CELL];
  const shade = (a: number[], b: number[], c: number[]) => {
    const y = (a[1] + b[1] + c[1]) / 3;
    const steep = (Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1])) / CELL;
    const color = palette.low.clone().lerp(palette.high, smoothstep(...(land.highLine ?? [5, 32]), y) * 0.8);
    color.lerp(palette.rock, smoothstep(0.55, 1, steep + smoothstep(45, 100, y) * 0.5));
    color.lerp(palette.peak, smoothstep(land.peakLine[0], land.peakLine[1], y));
    return color.multiplyScalar(0.93 + random() * 0.14);
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const p00 = corner(c, r);
      const p10 = corner(c + 1, r);
      const p01 = corner(c, r + 1);
      const p11 = corner(c + 1, r + 1);
      mesh.triangle(p00, p01, p10, shade(p00, p01, p10));
      mesh.triangle(p10, p01, p11, shade(p10, p01, p11));
    }
  }
  const ground = new Mesh(mesh.build(), new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 1 }));
  ground.receiveShadow = true;

  return {
    mesh: ground,
    bounds,
    distanceToTrack: (x, z) => nearTrack(x, z).distance,
    /** Height of the drawn surface, matching its triangles. */
    heightAt(x, z) {
      const fx = (x - bounds.minX) / CELL;
      const fz = (z - bounds.minZ) / CELL;
      const c = Math.min(cols - 1, Math.max(0, Math.floor(fx)));
      const r = Math.min(rows - 1, Math.max(0, Math.floor(fz)));
      const u = fx - c;
      const v = fz - r;
      const h = (dc: number, dr: number) => heights[(r + dr) * (cols + 1) + c + dc];
      return u + v <= 1
        ? h(0, 0) + (h(1, 0) - h(0, 0)) * u + (h(0, 1) - h(0, 0)) * v
        : h(1, 1) + (h(0, 1) - h(1, 1)) * (1 - u) + (h(1, 0) - h(1, 1)) * (1 - v);
    },
  };
}
