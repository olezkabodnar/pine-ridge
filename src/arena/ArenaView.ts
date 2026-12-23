import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, IcosahedronGeometry,
  LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RingGeometry, SphereGeometry, Vector3,
  type Scene,
} from 'three';
import { arena, ballConfig, padConfig, TEAMS, type Team } from '../config/arena';
import { merge, paint } from '../core/geometry';
import { grandstand } from '../tracks/scenery';
import { box, flat, glowing } from '../tracks/sceneryKit';
import { SmokePool } from '../vehicles/SmokePool';
import type { Ball } from './ball';
import type { Pad } from './geometry';

const { halfWidth: W, halfLength: L, corner: C, goalHalfWidth: G, goalHeight: H, goalDepth: D, wallHeight: WALL, curve: R, curveEnd } = arena;
const teamAt = (z: number): Team => (z < 0 ? 0 : 1);

/** Draws the stadium, the ball and the nitro pads. */
export class ArenaView {
  readonly group = new Group();
  private readonly ball = createBallMesh();
  /** Shows where the ball will come down. */
  private readonly marker = new Mesh(
    new RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16 }),
  );
  private readonly orbs: Mesh[];
  private readonly confetti: Record<Team, SmokePool>;
  private readonly axis = new Vector3();
  private time = 0;

  constructor(scene: Scene, pads: readonly Pad[]) {
    this.group.add(createPitch(), createWalls(), createCurve(), createGoal(0), createGoal(1), createSurroundings(), this.ball, this.marker);
    this.orbs = pads.map((pad) => this.addPad(pad));
    scene.add(this.group);
    this.confetti = { 0: new SmokePool(scene, 90, TEAMS[0].color, 0.8), 1: new SmokePool(scene, 90, TEAMS[1].color, 0.8) };
  }

  hide(): void {
    this.group.visible = false;
    this.clearConfetti();
  }

  clearConfetti(): void {
    for (const pool of Object.values(this.confetti)) pool.clear();
  }

  setBallVisible(visible: boolean): void {
    this.ball.visible = this.marker.visible = visible;
  }

  update(ball: Ball, pads: readonly Pad[], eye: Vector3, dt: number): void {
    this.time += dt;
    this.ball.position.set(ball.x, ball.y, ball.z);
    const speed = Math.hypot(ball.vx, ball.vz);
    if (speed > 0.05) this.ball.rotateOnWorldAxis(this.axis.set(ball.vz / speed, 0, -ball.vx / speed), (speed / ballConfig.radius) * dt);
    this.marker.position.set(ball.x, 0.05, ball.z);
    const height = ball.y - ballConfig.radius;
    this.marker.scale.setScalar(ballConfig.radius * (1 + height * 0.03));
    this.marker.material.opacity = Math.min(0.85, 0.25 + height * 0.12);
    pads.forEach((pad, i) => {
      const orb = this.orbs[i];
      orb.visible = pad.returnsIn === 0;
      if (pad.big) orb.position.y = 1.7 + Math.sin(this.time * 2 + i) * 0.2;
    });
    for (const pool of Object.values(this.confetti)) pool.update(eye, dt);
  }

  celebrate(team: Team, at: { x: number; y: number; z: number }): void {
    for (let i = 0; i < 90; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 5 + Math.random() * 24;
      this.confetti[team].emit(
        new Vector3(at.x, at.y, at.z),
        new Vector3(Math.cos(angle) * speed, 2 + Math.random() * 16, Math.sin(angle) * speed),
        0.5 + Math.random() * 1.3, 0.8 + Math.random() * 1.4,
      );
    }
  }

  private addPad({ x, z, big }: Pad): Mesh {
    const radius = big ? padConfig.bigRadius - 0.6 : 1.1;
    const base = new Mesh(new CylinderGeometry(radius, radius + 0.25, 0.1, 20).translate(0, 0.04, 0), new MeshStandardMaterial({ color: 0x3b3f48 }));
    base.position.set(x, 0, z);
    const orb = big
      ? new Mesh(new SphereGeometry(0.95, 14, 10), new MeshBasicMaterial({ color: 0xffc23a, toneMapped: false }))
      : new Mesh(new CylinderGeometry(0.75, 0.75, 0.14, 16), new MeshBasicMaterial({ color: 0xffc23a, toneMapped: false }));
    orb.position.set(x, 0.1, z);
    if (big) {
      const glow = new Mesh(
        new CylinderGeometry(1.5, 2.1, 3.4, 20, 1, true),
        new MeshBasicMaterial({ color: 0xffa51f, transparent: true, opacity: 0.2, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
      );
      orb.add(glow);
    }
    this.group.add(base, orb);
    return orb;
  }
}

/** White with dark patches around the corners of an icosahedron, like a football. */
function createBallMesh(): Mesh {
  const geometry = new IcosahedronGeometry(ballConfig.radius, 4);
  const position = geometry.getAttribute('position');
  const corners = new IcosahedronGeometry(1, 0).getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const centre = new Vector3();
  const corner = new Vector3();
  for (let i = 0; i < position.count; i += 3) {
    centre.set(0, 0, 0);
    for (let k = 0; k < 3; k++) centre.add(corner.fromBufferAttribute(position, i + k));
    centre.normalize();
    let nearest = Math.PI;
    for (let k = 0; k < corners.count; k++) nearest = Math.min(nearest, centre.angleTo(corner.fromBufferAttribute(corners, k)));
    const color = new Color(nearest < 0.3 ? 0x2a2d36 : 0xf4f1e8);
    for (let k = 0; k < 3; k++) color.toArray(colors, (i + k) * 3);
  }
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.55 }));
  mesh.castShadow = true;
  return mesh;
}

function createPitch(): Group {
  const group = new Group();
  const parts: BufferGeometry[] = [];
  const tile = (w: number, l: number, x: number, z: number, y: number, color: number) =>
    paint(new PlaneGeometry(w, l).rotateX(-Math.PI / 2).translate(x, y, z), color);
  const strips = 12;
  const length = (2 * L) / strips;
  for (let i = 0; i < strips; i++) parts.push(tile(2 * W, length, 0, -L + (i + 0.5) * length, 0, i % 2 ? 0x4f8f45 : 0x5a9c4d));
  for (const s of [-1, 1]) parts.push(tile(2 * G, D, 0, s * (L + D / 2), 0, s < 0 ? 0x2c4f86 : 0x9a5128));
  parts.push(tile(700, 700, 0, 0, -0.12, 0x3f4656));
  const ground = new Mesh(merge(parts), flat());
  ground.receiveShadow = true;

  const white = 0xf2f5ea;
  const line = (w: number, l: number, x: number, z: number) => tile(w, l, x, z, 0.02, white);
  const lines = [line(2 * W, 0.4, 0, 0), paint(new RingGeometry(11.6, 12, 48).rotateX(-Math.PI / 2).translate(0, 0.02, 0), white)];
  for (const s of [-1, 1]) {
    lines.push(line(2 * G, 0.4, 0, s * L), line(2 * G + 14, 0.4, 0, s * (L - 15)));
    for (const x of [-G - 7, G + 7]) lines.push(line(0.4, 15, x, s * (L - 7.5)));
  }
  const marks = new Mesh(merge(lines), new MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
  marks.receiveShadow = true;
  group.add(ground, marks);
  return group;
}

/** Outline of the pitch for one team's half, from one side of its goal round to the halfway line. */
function outline(side: number, end: number): [number, number][] {
  const points: [number, number][] = [[side * G, end * L]];
  for (let i = 0; i <= 8; i++) {
    const a = (i / 8) * (Math.PI / 2);
    points.push([side * (W - C + Math.sin(a) * C), end * (L - C + Math.cos(a) * C)]);
  }
  points.push([side * W, 0]);
  return points;
}

function createWalls(): Group {
  const group = new Group();
  for (const end of [-1, 1]) {
    const color = TEAMS[teamAt(end)].color;
    const glass: BufferGeometry[] = [];
    const tubes: BufferGeometry[] = [];
    const grid: number[] = [];
    const wall = ([x0, z0]: [number, number], [x1, z1]: [number, number], bottom: number) => {
      const length = Math.hypot(x1 - x0, z1 - z0);
      const place = (g: BufferGeometry, y: number) => paint(g.rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, y, (z0 + z1) / 2), color);
      glass.push(place(new PlaneGeometry(length, WALL - bottom), (WALL + bottom) / 2));
      tubes.push(place(new BoxGeometry(length, 0.3, 0.3), WALL));
      // A grid, so drivers can see the wall they are on
      const from = Math.max(bottom, 1);
      for (let y = 4; y < WALL; y += 4) if (y > from) grid.push(x0, y, z0, x1, y, z1);
      const posts = Math.max(1, Math.round(length / 4));
      for (let i = 0; i < posts; i++) {
        const [x, z] = [x0 + ((x1 - x0) * i) / posts, z0 + ((z1 - z0) * i) / posts];
        grid.push(x, from, z, x, WALL, z);
      }
      if (bottom === 0) tubes.push(place(new BoxGeometry(length, 0.35, 0.2), 0.2));
    };
    for (const side of [-1, 1]) {
      const points = outline(side, end);
      for (let i = 1; i < points.length; i++) wall(points[i - 1], points[i], 0);
    }
    wall([-G, end * L], [G, end * L], H);
    const lines = new BufferGeometry();
    lines.setAttribute('position', new BufferAttribute(new Float32Array(grid), 3));
    group.add(
      new LineSegments(lines, new LineBasicMaterial({ color: new Color(color).lerp(new Color(0xffffff), 0.4), transparent: true, opacity: 0.35, depthWrite: false })),
      new Mesh(merge(glass), new MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.13, depthWrite: false, side: DoubleSide })),
      new Mesh(merge(tubes), glowing()),
    );
  }
  return group;
}

const CURVE_STEPS = 8;

/** The curve that lets cars drive from the floor onto the walls. Only visible from inside, so it never blocks the camera. */
function createCurve(): Group {
  const group = new Group();
  for (const end of [-1, 1]) {
    const position: number[] = [];
    const colors: number[] = [];
    const team = new Color(TEAMS[teamAt(end)].color);
    for (const side of [-1, 1]) {
      // Foot of the wall, the way back inside, and the radius there
      const rows = [{ x: side * G, z: end * L, nx: 0, nz: -end, r: 0 }, { x: side * (G + curveEnd), z: end * L, nx: 0, nz: -end, r: R }];
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * (Math.PI / 2);
        const [nx, nz] = [-side * Math.sin(a), -end * Math.cos(a)];
        rows.push({ x: side * (W - C) - nx * C, z: end * (L - C) - nz * C, nx, nz, r: R });
      }
      rows.push({ x: side * W, z: 0, nx: -side, nz: 0, r: R });
      const at = ({ x, z, nx, nz, r }: (typeof rows)[number], k: number) => {
        const a = (k / CURVE_STEPS) * (Math.PI / 2);
        const away = r * (1 - Math.sin(a)) + 0.02;
        return [x + nx * away, r * (1 - Math.cos(a)) + 0.01, z + nz * away];
      };
      for (let i = 1; i < rows.length; i++) {
        for (let k = 0; k < CURVE_STEPS; k++) {
          const [a, b, c, d] = [at(rows[i - 1], k), at(rows[i], k), at(rows[i], k + 1), at(rows[i - 1], k + 1)];
          position.push(...(side * end > 0 ? [...a, ...c, ...b, ...a, ...d, ...c] : [...a, ...b, ...c, ...a, ...c, ...d]));
          const color = new Color(k % 2 ? 0x39404f : 0x414959).lerp(team, 0.1 + 0.3 * (k / CURVE_STEPS));
          for (let n = 0; n < 6; n++) colors.push(color.r, color.g, color.b);
        }
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
    geometry.computeVertexNormals();
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

function createGoal(team: Team): Group {
  const group = new Group();
  const end = team === 0 ? -1 : 1;
  const { color } = TEAMS[team];
  const bar = (w: number, h: number, d: number, x: number, y: number, z: number, c: number) => box(w, h, d, x, y, end * z, c);
  const frame = new Mesh(
    merge([bar(0.6, H + 0.3, 0.6, -G - 0.3, H / 2, L, color), bar(0.6, H + 0.3, 0.6, G + 0.3, H / 2, L, color), bar(2 * G + 1.2, 0.6, 0.6, 0, H + 0.3, L, color)]),
    glowing(),
  );
  const net: number[] = [];
  const step = 1.5;
  const strand = (...p: number[]) => net.push(p[0], p[1], end * p[2], p[3], p[4], end * p[5]);
  for (let x = -G; x <= G + 0.01; x += (2 * G) / Math.round((2 * G) / step)) {
    strand(x, 0, L + D, x, H, L + D);
    strand(x, H, L, x, H, L + D);
  }
  for (let y = 0; y <= H + 0.01; y += H / Math.round(H / step)) {
    strand(-G, y, L + D, G, y, L + D);
    for (const x of [-G, G]) strand(x, y, L, x, y, L + D);
  }
  for (let z = L; z <= L + D + 0.01; z += D / Math.round(D / step)) {
    strand(-G, H, z, G, H, z);
    for (const x of [-G, G]) strand(x, 0, z, x, H, z);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(net), 3));
  const lines = new LineSegments(geometry, new LineBasicMaterial({ color: new Color(color).lerp(new Color(0xffffff), 0.55), transparent: true, opacity: 0.55 }));
  group.add(frame, lines);
  return group;
}

function createSurroundings(): Group {
  const group = new Group();
  const stand = grandstand(44);
  const add = (x: number, z: number, turn: number) => {
    const copy = stand.clone();
    copy.scale.setScalar(1.35);
    copy.position.set(x, 0, z);
    copy.rotation.y = turn;
    group.add(copy);
  };
  for (const z of [-62, 0, 62]) {
    add(W + 11, z, 0);
    add(-W - 11, z, Math.PI);
  }
  for (const x of [-32, 32]) {
    add(x, L + D + 11, -Math.PI / 2);
    add(x, -L - D - 11, Math.PI / 2);
  }
  // Floodlights
  const metal: BufferGeometry[] = [];
  const lamps: BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [x, z] = [sx * (W + 32), sz * (L + 28)];
      const turn = Math.atan2(-x, -z);
      const place = (g: BufferGeometry, color: number) => paint(g.rotateX(0.3).rotateY(turn).translate(x, 42, z), color);
      metal.push(paint(new CylinderGeometry(0.6, 1.1, 42, 8).translate(x, 21, z), 0x4a5164), place(new BoxGeometry(14, 8, 0.8), 0x2c313f));
      for (let i = 0; i < 4; i++) for (let k = 0; k < 2; k++) lamps.push(place(new BoxGeometry(2.6, 2.6, 0.4).translate(-4.8 + i * 3.2, -1.7 + k * 3.4, 0.5), 0xfff6df));
    }
  }
  group.add(new Mesh(merge(metal), flat()), new Mesh(merge(lamps), glowing()));
  return group;
}
