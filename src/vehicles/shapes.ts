import { BoxGeometry, BufferGeometry, Color, Quaternion, Vector3 } from 'three';
import { MeshBuilder, paint } from '../core/geometry';

/** Cross-section of a body at `z`: half-widths and heights at the bottom, middle and top edges. */
export type Section = [z: number, wBottom: number, wMiddle: number, wTop: number, yBottom: number, yMiddle: number, yTop: number];

/** Skins a row of cross-sections into a closed, faceted body. */
export function loft(sections: Section[], color: number): BufferGeometry {
  const mesh = new MeshBuilder();
  const c = new Color(color);
  const rings = sections.map(([z, wb, wm, wt, yb, ym, yt]) => [
    [-wb, yb, z], [-wm, ym, z], [-wt, yt, z], [wt, yt, z], [wm, ym, z], [wb, yb, z],
  ]);
  for (let i = 0; i < rings.length - 1; i++) {
    for (let k = 0; k < 6; k++) {
      const n = (k + 1) % 6;
      mesh.quad(rings[i][k], rings[i + 1][k], rings[i + 1][n], rings[i][n], c);
    }
  }
  for (const ring of [rings[0], rings[rings.length - 1]]) {
    for (let k = 1; k < 5; k++) mesh.triangle(ring[0], ring[k], ring[k + 1], c);
  }
  return mesh.build();
}

export const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) =>
  paint(new BoxGeometry(w, h, d).translate(x, y, z), color);

export const mirrored = (make: (side: number) => BufferGeometry) => [make(-1), make(1)];

export function bar(from: [number, number, number], to: [number, number, number], thickness: number, color: number) {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const dir = b.clone().sub(a);
  const g = new BoxGeometry(thickness, thickness * 0.6, dir.length());
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), dir.normalize()));
  return paint(g.translate(...a.add(b).multiplyScalar(0.5).toArray()), color);
}

/** Height of a body's top edge at `z`. */
export function topAt(sections: readonly Section[], z: number): number {
  const next = sections.findIndex((s) => s[0] >= z);
  if (next <= 0) return sections.at(next)![6];
  const [a, b] = [sections[next - 1], sections[next]];
  return a[6] + ((b[6] - a[6]) * (z - a[0])) / (b[0] - a[0]);
}
