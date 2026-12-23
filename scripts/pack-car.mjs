// Packs a car body from a GLB file into the small JSON files in src/vehicles/models.
// Usage: node scripts/pack-car.mjs <body.glb> <out.json>
// The file needs the nodes and materials named below, in metres, with +Z to the front and +X to the driver's left.
import { readFileSync, writeFileSync } from 'node:fs';

const PARTS = { body: 'body', lights_front: 'body', lights_rear: 'body', bumper_front: 'bumper', mirror_left: 'mirrorLeft', mirror_right: 'mirrorRight' };
const MATERIALS = { paint: 'paint', trim: 'trim', accent: 'stripe', glass: 'glass', metal: 'metal', light_front: 'headlights', light_rear: 'taillights' };

const [, , input, output] = process.argv;
const file = readFileSync(input);
const jsonLength = file.readUInt32LE(12);
const gltf = JSON.parse(file.subarray(20, 20 + jsonLength));
const binary = file.subarray(28 + jsonLength);

const READ = { 5121: [1, 'readUInt8'], 5123: [2, 'readUInt16LE'], 5125: [4, 'readUInt32LE'], 5126: [4, 'readFloatLE'] };
function read(index) {
  const { bufferView, byteOffset = 0, componentType, count, type } = gltf.accessors[index];
  const view = gltf.bufferViews[bufferView];
  const [size, method] = READ[componentType];
  const width = type === 'VEC3' ? 3 : 1;
  const stride = view.byteStride ?? size * width;
  const start = (view.byteOffset ?? 0) + byteOffset;
  return Array.from({ length: count }, (_, i) => Array.from({ length: width }, (_, k) => binary[method](start + i * stride + k * size)));
}

const parts = {};
const places = {};
for (const node of gltf.nodes) {
  const move = node.translation ?? [0, 0, 0];
  if (node.rotation || node.scale || node.matrix || node.children) throw new Error(`${node.name}: only moved nodes are supported`);
  if (node.mesh === undefined) {
    places[node.name] = move;
    continue;
  }
  const part = PARTS[node.name];
  if (!part) throw new Error(`Unknown node ${node.name}`);
  for (const { attributes, indices, material } of gltf.meshes[node.mesh].primitives) {
    const name = MATERIALS[gltf.materials[material].name];
    if (!name) throw new Error(`Unknown material ${gltf.materials[material].name}`);
    const group = ((parts[part] ??= {})[name] ??= { corners: new Map(), positions: [], indices: [] });
    const points = read(attributes.POSITION);
    const order = indices === undefined ? points.map((_, i) => i) : read(indices).flat();
    for (const i of order) {
      // Tenths of a millimetre. Shared corners are stored once.
      const p = points[i].map((n, k) => Math.round((n + move[k]) * 1e4));
      const key = p.join();
      if (!group.corners.has(key)) {
        group.corners.set(key, group.positions.length / 3);
        group.positions.push(...p);
      }
      group.indices.push(group.corners.get(key));
    }
  }
}

const base64 = (array) => Buffer.from(array.buffer).toString('base64');
const packed = Object.fromEntries(Object.entries(parts).map(([part, materials]) => [part, Object.fromEntries(
  Object.entries(materials).map(([name, { positions, indices }]) => [name, { positions: base64(Int16Array.from(positions)), indices: base64(Uint16Array.from(indices)) }]),
)]));
writeFileSync(output, `${JSON.stringify({ spoiler: places.mount_spoiler, exhaust: places.exhaust_left, parts: packed }, null, 1)}\n`);
