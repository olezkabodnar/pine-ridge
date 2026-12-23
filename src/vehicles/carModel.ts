import {
  AdditiveBlending, BoxGeometry, BufferGeometry, ConeGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, TorusGeometry,
} from 'three';
import { damageConfig } from '../config/damage';
import { DEFAULT_LOOK, isLegacy, type CarLook } from '../config/garage';
import { merge, paint } from '../core/geometry';
import type { Zone } from '../physics/damage';
import { bodyShapes, type BodyShape } from './bodies';
import { carModels, unpack, wheel as modelWheel, wing as modelWing, type Part } from './carModels';
import { spoilerGeometry, wheelGeometry, WHEEL_RADIUS } from './carParts';
import { bar, box, loft, mirrored, topAt, type Section } from './shapes';

export const WHEEL_X = 0.85;
export const WHEEL_Z = 1.32;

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

/** Frees the graphics memory of a car that is no longer needed. */
export function disposeCarModel({ root }: CarModel): void {
  root.removeFromParent();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    o.geometry.dispose();
    (o.material as MeshStandardMaterial).dispose();
  });
}

export function createCarModel(color = 0xe0662b, look: Omit<CarLook, 'color'> = DEFAULT_LOOK): CarModel {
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
  const windows = { roughness: 0.12, metalness: 0.5 };
  const headlamps = { emissive: 0xffe9b8, emissiveIntensity: 1.1 };
  const taillamps = { emissive: 0xff1c10, emissiveIntensity: 0.35 };

  /** Adds a part of a model file. Returns the material of its brake lights, if it has any. */
  const addPart = (part: Part, parent = body) => {
    const get = (material: Parameters<typeof unpack>[1], paintedIn: number) => unpack(part, material, paintedIn);
    const addSome = (parts: BufferGeometry[], options: Parameters<typeof add>[1]) => (parts.length ? add(parts, options, parent) : null);
    addSome(get('paint', color), gloss);
    addSome([...get('trim', dark), ...get('stripe', cream), ...get('metal', 0xa7abb0)], matte);
    addSome(get('glass', 0x22323c), windows);
    addSome(get('headlights', 0xfff3d2), headlamps);
    return addSome(get('taillights', 0xa01818), taillamps);
  };

  /** Bodies made in code. Returns the material of the brake lights. */
  const buildLegacy = (shape: BodyShape) => {
    const { hull, roof } = shape;
    const [back, front] = [hull[0][0], hull.at(-1)![0]];
    const windscreen = shape.glass.at(-1)![0];
    /** How far the doors stick out more than on the coupe. */
    const wider = hull[3][2] - 0.93;
    const extras = shape.extras?.(color, dark);
    /** Thin racing stripe on top of a body. */
    const stripe = (sections: readonly Section[], width: number) =>
      loft(sections.map(([z, , , , , , top]) => [z, width, width, width, top - 0.02, top - 0.003, top + 0.01]), cream);
    const hood: Section[] = [windscreen, ...hull.map((s) => s[0]).filter((z) => z > windscreen + 0.05)].map((z) => [z, 0, 0, 0, 0, 0, topAt(hull, z)]);
    // Painted bodywork
    add(
      [
        loft(hull, color),
        loft(roof, color),
        ...shape.pillars.flatMap(([[x, y, z], [x2, y2, z2], thickness]) => mirrored((s) => bar([s * x, y, z], [s * x2, y2, z2], thickness, color))),
        ...(extras?.painted ?? []),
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
        stripe(roof, 0.12),
        stripe(hood, 0.14),
        ...(extras?.trim ?? []),
        ...mirrored((s) => paint(new CylinderGeometry(0.25, 0.25, 0.03, 16).rotateZ(Math.PI / 2).translate(s * (0.915 + wider * 1.6), 0.62, 0.05), cream)),
        ...mirrored((s) => box(0.03, 0.03, 0.16, s * (0.9 + wider), 0.79, -0.3, dark)),
        ...mirrored((s) => box(0.012, 0.5, 0.02, s * (0.927 + wider), 0.52, 0.72, dark)),
        ...mirrored((s) => box(0.012, 0.5, 0.02, s * (0.93 + wider), 0.52, -0.52, dark)),
        ...mirrored((s) => box(0.1, 0.09, 2.0, s * 0.9, 0.2, 0, dark)),
        ...mirrored((s) => box(0.22, 0.02, 0.3, s * (look.body === 'old-muscle' ? 0.55 : 0.38), topAt(hull, 1.2) + 0.012, 1.2, dark)),
        box(1.3, 0.16, 0.12, 0, 0.32, back + 0.03, dark),
        ...[-0.45, -0.15, 0.15, 0.45].map((x) => box(0.03, 0.16, 0.24, x, 0.27, back + 0.03, dark)),
        box(1.5, 0.17, 0.04, 0, 0.72, back + 0.01, dark),
        box(0.46, 0.13, 0.04, 0, 0.51, back, cream),
        ...mirrored((s) => paint(new CylinderGeometry(0.065, 0.065, 0.2, 10).rotateX(Math.PI / 2).translate(s * 0.42, 0.34, back - 0.03), 0xa7abb0)),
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
        loft(shape.glass, 0x22323c),
      ],
      windows,
    );

    // Lights
    add(
      mirrored((s) => paint(new BoxGeometry(0.34, 0.1, 0.1).rotateY(s * 0.3).translate(s * 0.55, shape.headlights, front - 0.03), 0xfff3d2)),
      headlamps,
    );
    return add(mirrored((s) => box(0.42, 0.09, 0.05, s * 0.5, 0.73, back - 0.005, 0xa01818)), taillamps);
  };
  const legacy = isLegacy(look.body) ? bodyShapes[look.body] : null;
  const model = isLegacy(look.body) ? null : carModels[look.body];
  const tail = (legacy ? buildLegacy(legacy) : addPart(model!.parts.body))!;

  // Parts that can come off
  const parts: LoosePart[] = [];
  const loose = (name: keyof typeof damageConfig.partLoss, zone: Zone) => {
    const object = new Group();
    body.add(object);
    parts.push({ name, object, zone, threshold: damageConfig.partLoss[name] });
    return object;
  };
  const [, deckY, deckZ] = model?.spoiler ?? [];
  const deck = legacy?.deck ?? { y: deckY!, z: deckZ!, rise: look.body === 'hatch' ? 0.55 : 0.8 };
  const spoiler = spoilerGeometry(look.spoiler, deck, color, dark);
  if (model && look.spoiler === 'wing') {
    const wing = loose('wing', 'rear');
    wing.position.set(0, deck.y, deck.z);
    addPart(modelWing, wing);
  } else if (spoiler) {
    const wing = loose('wing', 'rear');
    add(spoiler.painted, gloss, wing);
    add(spoiler.trim, matte, wing);
  }
  if (model) {
    addPart(model.parts.bumper, loose('bumper', 'front'));
    addPart(model.parts.mirrorLeft, loose('mirror', 'left'));
    addPart(model.parts.mirrorRight, loose('mirror', 'right'));
  } else if (legacy) {
    const front = legacy.hull.at(-1)![0];
    const { mirrors } = legacy;
    add(
      [
        box(1.74, 0.05, 0.4, 0, 0.2, front - 0.09, dark),
        box(1.0, 0.16, 0.06, 0, 0.38, front - 0.01, dark),
        box(0.8, 0.02, 0.07, 0, 0.36, front, 0x6d7276),
        box(0.8, 0.02, 0.07, 0, 0.41, front, 0x6d7276),
      ],
      matte,
      loose('bumper', 'front'),
    );
    // Local +X is the driver's left
    add([box(0.2, 0.13, 0.12, 0.95, mirrors.y, mirrors.z, color)], gloss, loose('mirror', 'left'));
    add([box(0.2, 0.13, 0.12, -0.95, mirrors.y, mirrors.z, color)], gloss, loose('mirror', 'right'));
  }

  // Nitro flames, with a bright core inside each
  const flame = merge([
    paint(new ConeGeometry(0.11, 0.8, 7).rotateX(-Math.PI / 2).translate(0, 0, -0.4), 0x2f7dff),
    paint(new ConeGeometry(0.065, 0.45, 7).rotateX(-Math.PI / 2).translate(0, 0, -0.22), 0xffd9a0),
  ]);
  const flameMaterial = new MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false, fog: false,
  });
  const [exhaustX, exhaustY, exhaustZ] = model?.exhaust ?? [0.42, 0.34, legacy!.hull[0][0] - 0.03];
  /** The pipes of the muscle car end in front of the rear wheels and point outwards. */
  const sideways = exhaustZ > -1.5;
  const flames = [-1, 1].map((s) => {
    const mesh = new Mesh(flame, flameMaterial);
    mesh.position.set(s * exhaustX, exhaustY, exhaustZ - (sideways ? 0 : 0.08));
    if (sideways) mesh.rotation.y = -s * 1.2;
    mesh.visible = false;
    root.add(mesh);
    return mesh;
  });

  // Wheels
  // Model files have real wheel arches, so their wheel can be open between the spokes
  const wheel = model && look.wheels === 'spoke'
    ? merge([...unpack(modelWheel, 'rubber', 0x222327), ...unpack(modelWheel, 'rim', 0xd6d8da)])
    : wheelGeometry(look.wheels);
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
