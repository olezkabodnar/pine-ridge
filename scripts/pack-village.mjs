// Turns map data of Babyntsi from OpenStreetMap into the small file in src/village/babyntsi.json.
// Usage: node scripts/pack-village.mjs <overpass.json>
// The input is the answer of https://overpass-api.de to this query, with `out geom;` at the end:
//   [out:json][bbox:50.608,29.990,50.664,30.078];
//   (way[highway];way[building];wr[landuse];wr[natural];way[amenity];node[amenity];node[shop];
//    node[highway=bus_stop];node[historic];node[man_made];);
// Map data © OpenStreetMap contributors, ODbL: https://www.openstreetmap.org/copyright
import { readFileSync, writeFileSync } from 'node:fs';

const ORIGIN = { lat: 50.637, lon: 30.026 };
/** Half the width and height of the map in metres. */
const HALF = { x: 2100, z: 2200 };
const CELL = 20;
const PER_LAT = 111250;
const PER_LON = 111412 * Math.cos((ORIGIN.lat * Math.PI) / 180);

const { elements } = JSON.parse(readFileSync(process.argv[2], 'utf8'));
// North is +Z and east is -X, as on the mini-map
const place = (p) => [-(p.lon - ORIGIN.lon) * PER_LON, (p.lat - ORIGIN.lat) * PER_LAT];
const inside = ([x, z], extra = 0) => Math.abs(x) < HALF.x + extra && Math.abs(z) < HALF.z + extra;
const round = (points) => points.flatMap((p) => p.map((v) => Math.round(v * 10) / 10));

/** Leaves out points that hardly change the line. */
function simplify(points, limit) {
  if (points.length < 3) return points;
  const [a, b] = [points[0], points.at(-1)];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  let worst = 0;
  let at = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i];
    const off = length < 0.01
      ? Math.hypot(p[0] - a[0], p[1] - a[1])
      : Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / length;
    if (off > worst) [worst, at] = [off, i];
  }
  if (worst <= limit) return [a, b];
  return [...simplify(points.slice(0, at + 1), limit).slice(0, -1), ...simplify(points.slice(at), limit)];
}

const KINDS = { trunk: 'main', tertiary: 'main', unclassified: 'street', residential: 'street', service: 'lane', track: 'track' };
const PAVED = new Set(['asphalt', 'sett', 'paving_stones', 'concrete']);
const roads = [];
for (const { type, tags = {}, geometry } of elements) {
  const kind = KINDS[tags.highway];
  if (type !== 'way' || !kind) continue;
  const paved = tags.surface ? PAVED.has(tags.surface) : kind === 'main' || kind === 'street';
  let run = [];
  const flush = () => {
    if (run.length > 1) roads.push({ kind, paved, ...(tags.name && { name: tags.name }), points: round(simplify(run, 0.6)) });
    run = [];
  };
  for (const p of geometry.map(place)) inside(p, 150) ? run.push(p) : flush();
  flush();
}

const centre = (points) => [0, 1].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length);
const buildings = [];
const places = [];
for (const { type, tags = {}, geometry, ...node } of elements) {
  const what = tags.amenity ?? (tags.shop ? 'shop' : tags.historic ?? tags.man_made ?? (tags.highway === 'bus_stop' ? 'bus_stop' : null));
  const points = type === 'way' ? geometry.map(place) : type === 'node' ? [place(node)] : null;
  if (!points) continue;
  if (tags.building && inside(points[0])) buildings.push(round(simplify(points, 0.3).slice(0, -1)));
  const kinds = ['bus_stop', 'shop', 'water_tower', 'mast', 'memorial', 'townhall', 'post_office', 'doctors', 'school', 'kindergarten', 'place_of_worship'];
  if (kinds.includes(what) && inside(points[0])) {
    // Only names of public places
    const named = ['bus_stop'].includes(what) && tags.name;
    places.push({ kind: what, at: round([centre(points)]), ...(named && { name: tags.name }) });
  }
}

/** Later ones cover earlier ones. */
const LAND = [
  ['forest', 'f'], ['wood', 'f'], ['grassland', 'g'], ['farmland', 'g'], ['orchard', 'o'], ['residential', 'r'],
  ['industrial', 'i'], ['religious', 'i'], ['cemetery', 'c'], ['wetland', 'm'], ['reservoir', 'w'], ['water', 'w'],
];
const areas = elements.flatMap(({ type, tags = {}, geometry, members }) => {
  const rank = LAND.findIndex(([name]) => name === tags.landuse || name === tags.natural);
  if (rank < 0) return [];
  const lines = (type === 'relation' ? members.map((m) => m.geometry).filter(Boolean) : [geometry]).map((g) => g.map(place));
  return [{ rank, lines }];
}).sort((a, b) => a.rank - b.rank);

// Even-odd rule over all border lines, so holes and pieces need no sorting out
const crosses = (lines, x, z) => {
  let odd = false;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [[ax, az], [bx, bz]] = [line[i - 1], line[i]];
      if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) odd = !odd;
    }
  }
  return odd;
};
const cols = (HALF.x * 2) / CELL;
const rows = (HALF.z * 2) / CELL;
const land = Array.from({ length: rows }, (_, r) => {
  const row = Array.from({ length: cols }, (_, c) => {
    const [x, z] = [-HALF.x + (c + 0.5) * CELL, -HALF.z + (r + 0.5) * CELL];
    // Water has exact outlines below
    return LAND[areas.findLast((a) => LAND[a.rank][1] !== 'w' && crosses(a.lines, x, z))?.rank]?.[1] ?? '.';
  }).join('');
  return row.replace(/(.)\1{2,}/g, (run, letter) => `${run.length}${letter}`);
});

/** Joins the pieces of an outline end to end. */
function rings(lines) {
  const left = lines.map((l) => [...l]);
  const same = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;
  const done = [];
  while (left.length) {
    const ring = left.pop();
    for (let i; !same(ring[0], ring.at(-1)); ) {
      i = left.findIndex((l) => same(l[0], ring.at(-1)) || same(l.at(-1), ring.at(-1)));
      if (i < 0) break;
      const [next] = left.splice(i, 1);
      if (!same(next[0], ring.at(-1))) next.reverse();
      ring.push(...next.slice(1));
    }
    done.push(ring);
  }
  return done;
}
const water = areas.filter((a) => LAND[a.rank][1] === 'w').flatMap((a) => rings(a.lines))
  .filter((ring) => ring.every((p) => inside(p, 600)) && ring.some((p) => inside(p)))
  .map((ring) => round(simplify(ring, 1).slice(0, -1)));

const out = { source: '© OpenStreetMap contributors, ODbL', half: HALF, cell: CELL, roads, buildings, places, water, land };
writeFileSync(new URL('../src/village/babyntsi.json', import.meta.url), `${JSON.stringify(out)}\n`);
console.log({ roads: roads.length, points: roads.reduce((n, r) => n + r.points.length / 2, 0), buildings: buildings.length, places: places.map((p) => p.kind + ' ' + p.at), water: water.map((w) => w.length / 2) });
