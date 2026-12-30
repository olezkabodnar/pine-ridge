import {
  BackSide, BoxGeometry, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry, ShapeUtils, SRGBColorSpace, Vector2,
  type BufferGeometry, type Texture,
} from 'three';
import { MeshBuilder } from '../core/geometry';
import { bricks, onWalls, waves } from './surfaces';
import type { Block } from './VillageMap';

/** Building blocks for everything that is drawn in the village. */

/** Boxes, roofs and signs in the space of one object that stands somewhere, turned. Local +Z is its front. */
export class Turned {
  private readonly sin: number;
  private readonly cos: number;

  constructor(private readonly mesh: MeshBuilder, private readonly x: number, private readonly z: number, angle: number) {
    this.sin = Math.sin(angle);
    this.cos = Math.cos(angle);
  }

  at(x: number, y: number, z: number): number[] {
    return [this.x + x * this.cos + z * this.sin, y, this.z - x * this.sin + z * this.cos];
  }

  /** `y` is the bottom. All faces point outwards, or shadows would get stripes. */
  box(w: number, h: number, d: number, x: number, y: number, z: number, color: Color): void {
    const [a, b, c, e] = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [x + (u * w) / 2, z + (v * d) / 2]);
    const corners = [a, b, c, e];
    corners.forEach((p, i) => {
      const q = corners[(i + 1) % 4];
      this.mesh.quad(this.at(q[0], y, q[1]), this.at(p[0], y, p[1]), this.at(p[0], y + h, p[1]), this.at(q[0], y + h, q[1]), color);
    });
    this.mesh.quad(this.at(e[0], y + h, e[1]), this.at(c[0], y + h, c[1]), this.at(b[0], y + h, b[1]), this.at(a[0], y + h, a[1]), color);
  }

  /** A pitched roof with its ridge along local X, and the walls below its ends. */
  roof(w: number, d: number, y: number, rise: number, over: number, color: Color, wall: Color, cover = this.mesh): void {
    const [hw, hd] = [w / 2 + over, d / 2 + over];
    const low = y - (rise * over) / (d / 2);
    for (const s of [-1, 1]) {
      cover.quad(this.at(-s * hw, low, s * hd), this.at(s * hw, low, s * hd), this.at(s * hw, y + rise, 0), this.at(-s * hw, y + rise, 0), color);
      this.mesh.triangle(this.at((s * w) / 2, y, (s * d) / 2), this.at((s * w) / 2, y, (-s * d) / 2), this.at((s * w) / 2, y + rise - 0.05, 0), wall);
    }
  }

  /** A flat pane just in front of a wall. `side` is 0 front, 1 back, 2 left, 3 right. */
  pane(side: number, out: number, along: number, y: number, w: number, h: number, color: Color): void {
    const p = (u: number, v: number) =>
      side === 0 ? this.at(u, v, out) : side === 1 ? this.at(u, v, -out) : side === 2 ? this.at(out, v, u) : this.at(-out, v, u);
    this.mesh.quad(p(along - w / 2, y), p(along + w / 2, y), p(along + w / 2, y + h), p(along - w / 2, y + h), color);
  }
}

export const solid = (map: Texture | null = null) => new MeshStandardMaterial({ map, vertexColors: true, flatShading: true, roughness: 0.92, side: DoubleSide, shadowSide: BackSide });

/**
 * Surfaces on the ground lie almost on top of each other. They are drawn in a fixed order and only
 * the ground itself fills the depth buffer, so they never flicker, however far away they are.
 */
export function onGround(geometry: BufferGeometry, layer: number, options: { roughness?: number; metalness?: number; map?: Texture } = {}): Mesh {
  const material = new MeshStandardMaterial({
    vertexColors: true, map: options.map ?? null, roughness: options.roughness ?? 0.96, metalness: options.metalness ?? 0, side: DoubleSide,
    depthWrite: layer === 0, polygonOffset: layer > 0, polygonOffsetFactor: -layer, polygonOffsetUnits: -layer * 4,
  });
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.renderOrder = layer - 20;
  mesh.frustumCulled = false;
  return mesh;
}

/** Buildings in one part of the village: plain parts, brick walls and wavy roofs. */
export class BuildingParts {
  readonly plain = new MeshBuilder();
  readonly masonry = new MeshBuilder();
  readonly roofs = new MeshBuilder();

  meshes(): Mesh[] {
    const looks = (materials ??= { plain: solid(), masonry: solid(bricks()), roofs: solid(waves()) });
    return (['plain', 'masonry', 'roofs'] as const).flatMap((part) => {
      const geometry = this[part].build();
      if (geometry.getAttribute('position').count === 0) return [];
      const mesh = new Mesh(part === 'plain' ? geometry : onWalls(geometry, 1.6), looks[part]);
      mesh.castShadow = mesh.receiveShadow = true;
      return [mesh];
    });
  }
}
let materials: Record<'plain' | 'masonry' | 'roofs', MeshStandardMaterial> | null = null;

/** All normals point up, whichever way round the triangles are. */
export function level(mesh: MeshBuilder): BufferGeometry {
  const geometry = mesh.build();
  const normal = geometry.getAttribute('normal');
  for (let i = 0; i < normal.count; i++) normal.setXYZ(i, 0, 1, 0);
  // DoubleSide turns normals over on back faces, so make every triangle face up
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i += 3) {
    const [ax, az, bx, bz, cx, cz] = [position.getX(i), position.getZ(i), position.getX(i + 1), position.getZ(i + 1), position.getX(i + 2), position.getZ(i + 2)];
    if ((bz - az) * (cx - ax) - (bx - ax) * (cz - az) >= 0) continue;
    position.setX(i + 1, cx);
    position.setZ(i + 1, cz);
    position.setX(i + 2, bx);
    position.setZ(i + 2, bz);
  }
  return geometry;
}

/** A big building with a flat roof: the school, shops, workshops. */
export function addBlock(mesh: MeshBuilder, { outline, height }: Block, look: { wall?: number; plinth?: number; edge?: number } = {}): void {
  const wall = new Color(look.wall ?? (height > 5 ? 0xd9d0bb : 0xc4bcab));
  const [glass, edge, frame, plinth] = [new Color(0x46606f), new Color(look.edge ?? 0x7f7a70), new Color(0xf1eee6), new Color(look.plinth ?? 0x8f8a80)];
  const contour = outline.flatMap((_, i) => (i % 2 ? [] : [new Vector2(outline[i], outline[i + 1])]));
  const turn = Math.sign(ShapeUtils.area(contour));
  contour.forEach((a, i) => {
    const b = contour[(i + 1) % contour.length];
    const length = a.distanceTo(b);
    if (length < 0.05) return;
    const [tx, tz] = [(b.x - a.x) / length, (b.y - a.y) / length];
    const [nx, nz] = [tz * turn, -tx * turn];
    const at = (along: number, y: number, out: number) => [a.x + tx * along + nx * out, y, a.y + tz * along + nz * out];
    const pane = (from: number, to: number, low: number, high: number, out: number, color: Color) =>
      turn > 0
        ? mesh.quad(at(to, low, out), at(from, low, out), at(from, high, out), at(to, high, out), color)
        : mesh.quad(at(from, low, out), at(to, low, out), at(to, high, out), at(from, high, out), color);
    pane(0, length, 0, height, 0, wall);
    pane(0, length, 0, 0.6, 0.06, plinth);
    pane(0, length, height - 0.35, height + 0.25, 0.08, edge);
    const count = Math.floor(length / 3);
    for (let floor = 0; floor * 3.2 + 3 < height; floor++) {
      for (let k = 0; k < count; k++) {
        const middle = ((k + 0.5) / count) * length;
        const low = floor * 3.2 + 0.95;
        pane(middle - 0.92, middle + 0.92, low - 0.12, low + 1.62, 0.04, frame);
        pane(middle - 0.8, middle - 0.05, low, low + 1.5, 0.07, glass);
        pane(middle + 0.05, middle + 0.8, low, low + 1.5, 0.07, glass);
      }
    }
  });
  for (const [a, b, c] of ShapeUtils.triangulateShape(contour, [])) {
    mesh.triangle(...([a, b, c].map((i) => [contour[i].x, height, contour[i].y]) as [number[], number[], number[]]), edge);
  }
}

/** A painted board that can be read from local +Z, and from behind too. */
export function board(text: string, w: number, h: number, back: string, ink: string): Group {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round((512 * h) / w);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = ink;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);
  ctx.fillStyle = ink;
  ctx.font = `bold ${Math.round(canvas.height * 0.56)}px Bahnschrift, 'Arial Narrow', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 256, canvas.height * 0.53, 450);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  const group = new Group();
  const material = new MeshStandardMaterial({ map: texture, roughness: 0.8 });
  for (const s of [1, -1]) {
    const face = new Mesh(new PlaneGeometry(w, h), material);
    face.position.z = s * 0.05;
    face.rotation.y = s > 0 ? 0 : Math.PI;
    group.add(face);
  }
  const plate = new Mesh(new BoxGeometry(w + 0.04, h + 0.04, 0.08), new MeshStandardMaterial({ color: 0x85888c, roughness: 0.7 }));
  plate.castShadow = true;
  group.add(plate);
  return group;
}
