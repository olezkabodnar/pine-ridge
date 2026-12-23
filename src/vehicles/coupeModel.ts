import { BufferAttribute, BufferGeometry } from 'three';
import { paint } from '../core/geometry';
import data from './models/coupe.json';

/**
 * The coupe, its wing and its wheel, designed in Claude 3D Builds and put together from its 3MF files.
 * Positions are stored in tenths of a millimetre, as 16-bit numbers in base64.
 */
type Packed = { positions: string; indices: string };
type Material = 'paint' | 'trim' | 'stripe' | 'glass' | 'metal' | 'headlights' | 'taillights' | 'rubber' | 'rim';
export type CoupePart = keyof typeof data;

const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer;

/** One material of one part in a flat colour. Empty if the part has none of it. */
export function coupeGeometry(part: CoupePart, material: Material, color: number): BufferGeometry[] {
  const packed = (data[part] as Partial<Record<Material, Packed>>)[material];
  if (!packed) return [];
  const geometry = new BufferGeometry();
  const positions = Float32Array.from(new Int16Array(bytes(packed.positions)), (n) => n / 1e4);
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setIndex(new BufferAttribute(new Uint16Array(bytes(packed.indices)), 1));
  const separate = geometry.toNonIndexed();
  separate.computeVertexNormals();
  return [paint(separate, color)];
}
