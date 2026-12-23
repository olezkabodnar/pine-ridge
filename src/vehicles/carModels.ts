import { BufferAttribute, BufferGeometry } from 'three';
import type { ModelId } from '../config/garage';
import { paint } from '../core/geometry';
import coupe from './models/coupe.json';
import hatch from './models/hatch.json';
import muscle from './models/muscle.json';
import pickup from './models/pickup.json';
import shared from './models/shared.json';

/**
 * Cars designed with Claude, made from GLB files by scripts/pack-car.mjs.
 * Positions are stored in tenths of a millimetre, as 16-bit numbers in base64.
 */
type Material = 'paint' | 'trim' | 'stripe' | 'glass' | 'metal' | 'headlights' | 'taillights' | 'rubber' | 'rim';
export type Part = Partial<Record<Material, { positions: string; indices: string }>>;

export interface CarModelFile {
  /** Where a spoiler stands, and the end of the left exhaust pipe. */
  spoiler: number[];
  exhaust: number[];
  parts: Record<'body' | 'bumper' | 'mirrorLeft' | 'mirrorRight', Part>;
}

export const carModels: Record<ModelId, CarModelFile> = { coupe, hatch, muscle, pickup };
export const wing: Part = shared.wing;
export const wheel: Part = shared.wheel;

const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;

/** One material of a part in a flat colour. Empty if the part has none of it. */
export function unpack(part: Part, material: Material, color: number): BufferGeometry[] {
  const packed = part[material];
  if (!packed) return [];
  const geometry = new BufferGeometry();
  const positions = Float32Array.from(new Int16Array(bytes(packed.positions)), (n) => n / 1e4);
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(bytes(packed.indices)), 1));
  const separate = geometry.toNonIndexed();
  separate.computeVertexNormals();
  return [paint(separate, color)];
}
