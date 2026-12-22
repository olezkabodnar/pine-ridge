import {
  AdditiveBlending, BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, Quaternion,
  TorusGeometry, Vector3,
} from 'three';
import { damageConfig } from '../config/damage';
import { merge, MeshBuilder, paint } from '../core/geometry';
import type { Zone } from '../physics/damage';

export const WHEEL_RADIUS = 0.36;
export const WHEEL_X = 0.85;
export const WHEEL_Z = 1.32;

/** Cross-section of a body at `z`: half-widths and heights at the bottom, middle and top edges. */
type Section = [z: number, wBottom: number, wMiddle: number, wTop: number, yBottom: number, yMiddle: number, yTop: number];

/** Skins a row of cross-sections into a closed, faceted body. */
function loft(sections: Section[], color: number): BufferGeometry {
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

const box = (w: number, h: number, d: number, x: number, y: number, z: number, color: number) =>
  paint(new BoxGeometry(w, h, d).translate(x, y, z), color);

const mirrored = (make: (side: number) => BufferGeometry) => [make(-1), make(1)];

function bar(from: [number, number, number], to: [number, number, number], thickness: number, color: number) {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const dir = b.clone().sub(a);
  const g = new BoxGeometry(thickness, thickness * 0.6, dir.length());
  g.applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), dir.normalize()));
  return paint(g.translate(...a.add(b).multiplyScalar(0.5).toArray()), color);
}

function wheelGeometry(): BufferGeometry {
  const width = 0.28;
  const parts = [
    paint(new CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, width, 18).rotateZ(Math.PI / 2), 0x222327),
    paint(new CylinderGeometry(0.25, 0.25, width + 0.01, 14).rotateZ(Math.PI / 2), 0x4a4d54),
    paint(new CylinderGeometry(0.06, 0.06, width + 0.05, 6).rotateZ(Math.PI / 2), 0xc7392f),
  ];
  for (let i = 0; i < 5; i++) {
    parts.push(paint(new BoxGeometry(width + 0.03, 0.46, 0.055).rotateX((i / 5) * Math.PI), 0xd6d8da));
  }
  return merge(parts);
}

/** Something that falls off when its zone is damaged enough. */
export interface LoosePart {
  name: string;
  object: Group;
  zone: Zone;
  threshold: number;
}

export interface CarModel {
  /** Placed on the road. */
  root: Group;
  /** Leans and dips relative to the wheels. */
  body: Group;
  /** Front left, front right, rear left, rear right. */
  wheels: { steer: Group; spin: Mesh }[];
  parts: LoosePart[];
  setBrakeLights(on: boolean): void;
  /** Length of the exhaust flames. 0 hides them. */
  setFlames(length: number): void;
}

export function createCarModel(color = 0xe0662b): CarModel {
  const root = new Group();
  const body = new Group();
  root.add(body);

  const cream = 0xf1e9d8;
  const dark = 0x24262b;
  const add = (parts: BufferGeometry[], options: ConstructorParameters<typeof MeshStandardMaterial>[0], parent = body) => {
    const material = new MeshStandardMaterial({ vertexColors: true, flatShading: true, side: DoubleSide, ...options });
    const mesh = new Mesh(merge(parts), material);
    mesh.castShadow = true;
    parent.add(mesh);
    return material;
  };
  const gloss = { roughness: 0.32, metalness: 0.15 };
  const matte = { roughness: 0.75 };

  // Painted bodywork
  add(
    [
      loft(
        [
          [-2.15, 0.76, 0.86, 0.74, 0.38, 0.62, 0.86],
          [-1.9, 0.88, 0.94, 0.8, 0.26, 0.6, 0.94],
          [-1.3, 0.9, 0.96, 0.82, 0.2, 0.6, 0.96],
          [-0.4, 0.9, 0.93, 0.82, 0.18, 0.58, 0.92],
          [0.5, 0.9, 0.93, 0.8, 0.18, 0.56, 0.88],
          [1.3, 0.9, 0.95, 0.76, 0.2, 0.56, 0.8],
          [1.9, 0.86, 0.9, 0.66, 0.22, 0.5, 0.68],
          [2.15, 0.74, 0.78, 0.58, 0.3, 0.46, 0.56],
        ],
        color,
      ),
      loft([[-0.86, 0.62, 0.62, 0.56, 1.27, 1.3, 1.32], [-0.35, 0.63, 0.63, 0.56, 1.29, 1.34, 1.37], [0.14, 0.62, 0.62, 0.56, 1.28, 1.31, 1.33]], color),
      ...mirrored((s) => bar([s * 0.61, 1.3, 0.1], [s * 0.72, 0.87, 0.95], 0.09, color)),
      ...mirrored((s) => bar([s * 0.61, 1.29, -0.8], [s * 0.7, 0.93, -1.45], 0.12, color)),
      ...mirrored((s) => bar([s * 0.63, 1.3, -0.42], [s * 0.76, 0.9, -0.48], 0.09, color)),
      ...[-1, 1].flatMap((s) =>
        [-WHEEL_Z, WHEEL_Z].map((z) =>
          paint(new TorusGeometry(0.45, 0.07, 4, 10, Math.PI).rotateY(Math.PI / 2).translate(s * 0.93, WHEEL_RADIUS, z), color),
        ),
      ),
    ],
    gloss,
  );

  // Trim, stripes and other matte parts
  add(
    [
      loft([[-0.85, 0.12, 0.12, 0.12, 1.325, 1.33, 1.335], [-0.35, 0.12, 0.12, 0.12, 1.37, 1.375, 1.38], [0.14, 0.12, 0.12, 0.12, 1.33, 1.335, 1.34]], cream),
      loft([[0.95, 0.15, 0.15, 0.15, 0.82, 0.84, 0.853], [1.3, 0.15, 0.15, 0.15, 0.78, 0.8, 0.81], [1.9, 0.13, 0.13, 0.13, 0.66, 0.68, 0.69], [2.13, 0.12, 0.12, 0.12, 0.55, 0.56, 0.58]], cream),
      ...mirrored((s) => paint(new CylinderGeometry(0.25, 0.25, 0.03, 16).rotateZ(Math.PI / 2).translate(s * 0.915, 0.62, 0.05), cream)),
      ...mirrored((s) => box(0.03, 0.03, 0.16, s * 0.9, 0.79, -0.3, dark)),
      ...mirrored((s) => box(0.012, 0.5, 0.02, s * 0.927, 0.52, 0.72, dark)),
      ...mirrored((s) => box(0.012, 0.5, 0.02, s * 0.93, 0.52, -0.52, dark)),
      ...mirrored((s) => box(0.1, 0.09, 2.0, s * 0.9, 0.2, 0, dark)),
      ...mirrored((s) => box(0.22, 0.02, 0.3, s * 0.38, 0.83, 1.2, dark)),
      box(1.3, 0.16, 0.12, 0, 0.32, -2.12, dark),
      ...[-0.45, -0.15, 0.15, 0.45].map((x) => box(0.03, 0.16, 0.24, x, 0.27, -2.12, dark)),
      box(1.5, 0.17, 0.04, 0, 0.72, -2.14, dark),
      box(0.46, 0.13, 0.04, 0, 0.51, -2.15, cream),
      ...mirrored((s) => paint(new CylinderGeometry(0.065, 0.065, 0.2, 10).rotateX(Math.PI / 2).translate(s * 0.42, 0.34, -2.18), 0xa7abb0)),
      ...[-1, 1].flatMap((s) =>
        [-WHEEL_Z, WHEEL_Z].map((z) =>
          paint(new CylinderGeometry(0.43, 0.43, 0.3, 18).rotateZ(Math.PI / 2).translate(s * 0.82, WHEEL_RADIUS, z), 0x131417),
        ),
      ),
    ],
    matte,
  );

  // Windows
  add(
    [
      loft(
        [
          [-1.5, 0.7, 0.69, 0.66, 0.84, 0.9, 0.95],
          [-0.8, 0.77, 0.7, 0.6, 0.86, 1.1, 1.29],
          [0.08, 0.77, 0.7, 0.6, 0.84, 1.08, 1.3],
          [0.98, 0.73, 0.72, 0.7, 0.78, 0.82, 0.86],
        ],
        0x22323c,
      ),
    ],
    { roughness: 0.12, metalness: 0.5 },
  );

  // Lights
  add(
    mirrored((s) => paint(new BoxGeometry(0.34, 0.1, 0.1).rotateY(s * 0.3).translate(s * 0.55, 0.52, 2.12), 0xfff3d2)),
    { emissive: 0xffe9b8, emissiveIntensity: 1.1 },
  );
  const tail = add(mirrored((s) => box(0.42, 0.09, 0.05, s * 0.5, 0.73, -2.155, 0xa01818)), { emissive: 0xff1c10, emissiveIntensity: 0.35 });

  // Parts that can come off
  const parts: LoosePart[] = [];
  const loose = (name: keyof typeof damageConfig.partLoss, zone: Zone) => {
    const object = new Group();
    body.add(object);
    parts.push({ name, object, zone, threshold: damageConfig.partLoss[name] });
    return object;
  };
  const wing = loose('wing', 'rear');
  add(
    [
      paint(new BoxGeometry(1.62, 0.05, 0.36).rotateX(0.14).translate(0, 1.27, -1.98), color),
      ...mirrored((s) => box(0.04, 0.2, 0.42, s * 0.82, 1.24, -1.98, color)),
    ],
    gloss,
    wing,
  );
  add(mirrored((s) => box(0.05, 0.3, 0.16, s * 0.55, 1.1, -1.94, dark)), matte, wing);
  add(
    [
      box(1.74, 0.05, 0.4, 0, 0.2, 2.06, dark),
      box(1.0, 0.16, 0.06, 0, 0.38, 2.14, dark),
      box(0.8, 0.02, 0.07, 0, 0.36, 2.15, 0x6d7276),
      box(0.8, 0.02, 0.07, 0, 0.41, 2.15, 0x6d7276),
    ],
    matte,
    loose('bumper', 'front'),
  );
  // Local +X is the driver's left
  add([box(0.2, 0.13, 0.12, 0.95, 0.99, 0.62, color)], gloss, loose('mirror', 'left'));
  add([box(0.2, 0.13, 0.12, -0.95, 0.99, 0.62, color)], gloss, loose('mirror', 'right'));

  // Nitro flames, with a bright core inside each
  const flame = merge([
    paint(new ConeGeometry(0.11, 0.8, 7).rotateX(-Math.PI / 2).translate(0, 0, -0.4), 0x2f7dff),
    paint(new ConeGeometry(0.065, 0.45, 7).rotateX(-Math.PI / 2).translate(0, 0, -0.22), 0xffd9a0),
  ]);
  const flameMaterial = new MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false, fog: false,
  });
  const flames = [-1, 1].map((s) => {
    const mesh = new Mesh(flame, flameMaterial);
    mesh.position.set(s * 0.42, 0.34, -2.28);
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  });

  // Wheels
  const wheel = wheelGeometry();
  const wheelMaterial = new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.65 });
  const wheels = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([x, z]) => {
    const steer = new Group();
    steer.position.set(x * WHEEL_X, WHEEL_RADIUS, z * WHEEL_Z);
    const spin = new Mesh(wheel, wheelMaterial);
    spin.castShadow = true;
    steer.add(spin);
    root.add(steer);
    return { steer, spin };
  });

  return {
    root,
    body,
    wheels,
    parts,
    setBrakeLights: (on) => { tail.emissiveIntensity = on ? 3 : 0.35; },
    setFlames: (length) => {
      for (const f of flames) {
        f.visible = length > 0;
        f.scale.set(1, 1, Math.max(0.01, length));
      }
    },
  };
}
