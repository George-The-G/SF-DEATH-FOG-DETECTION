/* Keep a level's trees off its road. A plant may stand at the curb, but no part of it may be drawn over the road lower than CLEAR metres, so nothing brushes the skater or the camera.
   High branches may arch over, as redwoods do.
     node tools/tracks/clear_road.mjs <track-id | folder of a built level> [--check | --seat]
   Runs on the finished stand.bin, so it works the same for levels made from laser points (build_stand.mjs) and from maps alone (foliage.py). Each tree in the way gets the smallest change that
   helps: a narrower crown, its lower branches taken off, a step back from the road, or, when none of that is enough, it goes. Then the file is read back and checked: exit code 1 when a plant
   still touches the road. --check: only that. --seat: first put every tree on the level's ground as it is now. Running it twice changes nothing. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import { parse, wallsOf } from '../../site/v3/city/laser.js';
import { createWorld, loadWorld } from '../../site/v3/game/world/index.js';
import { FEET, KINDS, LUSH, modelOf, packStand, readStand } from '../../site/v3/game/render/trees.js';

export const CLEAR = 4.5;  // m over the road that stay free: what road crews keep free over a lane, and well above the camera
const SPARE = .2;          // m the tidied trees stay farther off than they must: wind moves leaves
const BAND = .5, BELOW = .3, STEP = .25, ROUND = 48; // m: height bands of a tree's outline; how far under the road's surface still counts; the search for the road around a tree, in so many directions
const cut = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const unzip = (b) => cut(b[0] === 0x1f ? gunzipSync(b) : b);

/// The few parts of three.js that the tree models are made with, so that a level can be built without it. A test compares the result with the real ones.
const T = (1 + Math.sqrt(5)) / 2, ICO = [-1, T, 0, 1, T, 0, -1, -T, 0, 1, -T, 0, 0, -1, T, 0, 1, T, 0, -1, -T, 0, 1, -T, T, 0, -1, T, 0, 1, -T, 0, -1, -T, 0, 1];
const FACES = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
export const SHAPES = {
  IcosahedronGeometry: class { constructor() { const l = Math.hypot(1, T); this.attributes = { position: { array: Float32Array.from(FACES.map((_, k) => FACES[k - k % 3 + (k + 1) % 3]).flatMap((i) => [ICO[i * 3] / l, ICO[i * 3 + 1] / l, ICO[i * 3 + 2] / l])) } }; } dispose() {} },
  InstancedBufferGeometry: class { constructor() { this.attributes = {}; } setAttribute(n, a) { this.attributes[n] = a; } },
  Float32BufferAttribute: class { constructor(array) { this.array = array; } },
};

const models = new Map();
/// The edges of a kind's model, near and far: five points along each, a point being [x, z, height, limb x, limb z, lift, bark].
function pointsOf(kind) {
  if (models.has(kind)) return models.get(kind);
  const seen = new Map();
  for (const fine of [false, true]) {
    const { position: { array: P }, aLimb: { array: L }, aShade: { array: S } } = modelOf(SHAPES, kind, fine, true).attributes, at = (i) => [P[i * 3], P[i * 3 + 2], P[i * 3 + 1], L[i * 3], L[i * 3 + 1], L[i * 3 + 2], S[i * 2 + 1]];
    for (let i = 0; i < P.length / 3; i += 3) for (let k = 0; k < 3; k++) { const a = at(i + k), b = at(i + (k + 1) % 3), key = [a, b].map((q) => q.map((v) => v.toFixed(3)).join()).sort().join(' '); if (!seen.has(key)) seen.set(key, [0, .25, .5, .75, 1].map((u) => a.map((v, m) => v + (b[m] - v) * u))); }
  }
  const out = [...seen.values()]; models.set(kind, out); return out;
}
/* How far a tree reaches from its trunk, in bands of height from 1 m under its foot: [band] -> m. As the shader of render/trees.js draws it in a level (lumps(), wild), in the direction in which it
   leans and is widest, for which way that is differs from tree to tree. t: { kind, h, r, wood, foot, taper }, the last two as in the file (0 to 255). */
export function outline({ kind, h, r, wood, foot, taper }) {
  const R = r * (wood ? LUSH : 1), H = h, thick = .07 + .011 * h, lift = KINDS[kind] === 'column' ? H : Math.min(1.92 * Math.sqrt(R * H), 1.3 * H), soft = (a, b, v) => { const u = Math.min(1, Math.max(0, (v - a) / (b - a))); return u * u * (3 - 2 * u); };
  const out = new Float32Array(Math.ceil((H * 1.6 + 3) / BAND) + 1);
  for (const edge of pointsOf(kind)) { let b0 = 0, far0 = -1; for (const [x, z, y, lx, lz, up, bark] of edge) {
    const wide = 1 + ((.76 + .48 * taper / 255) - 1) * soft(.45, .95, y) * (1 - bark), shift = (foot / 255 - FEET[kind]) * .55 * soft(.02, .38, y); // wood and leaves alike (CROWN_AT)
    const high = Math.min(1.08, Math.max(-.04, y + shift)) * H + up * lift, far = Math.hypot(x, z) * R * wide / .86 + Math.hypot(lx, lz) * thick + .08 * Math.max(0, high), b = Math.floor((high + 1) / BAND);
    for (let q = Math.max(0, far0 < 0 ? b : Math.min(b, b0)), most = Math.max(far, far0); q <= Math.min(out.length - 1, far0 < 0 ? b : Math.max(b, b0)); q++) if (most > out[q]) out[q] = most; // a trunk has no corners between its ends: every band on the way counts
    b0 = b; far0 = far;
  } }
  return out;
}

/// The road around a place: [distance, height of its surface, direction] of every point of it up to `reach` metres away.
export function roadAround(world, x, z, reach) {
  const out = [], sf = {};
  for (let q = 0; q < ROUND; q++) { const a = q * 2 * Math.PI / ROUND, c = Math.cos(a), s = Math.sin(a); for (let d = 0; d <= reach + STEP; d += STEP) { world.surface(x + c * d, z + s * d, 0, 0, sf); if (sf.onRoad) out.push([Math.max(0, d - STEP), sf.y, a]); } }
  return out;
}
/// How far a tree with its foot at height y reaches over the road (m), lower than CLEAR above it. 0 or less: it does not touch.
export function over(shape, y, road) {
  let most = -Infinity;
  for (const [d, ry] of road) { const from = Math.max(0, Math.floor((ry - BELOW - y + 1) / BAND)), to = Math.min(shape.length - 1, Math.floor((ry + CLEAR - y + 1) / BAND - 1e-6)); for (let b = from; b <= to; b++) if (shape[b] - d > most && shape[b] > 0) most = shape[b] - d; }
  return most;
}
const treeOf = (S, i) => ({ x: S.x[i], y: S.y[i], z: S.z[i], kind: S.kind[i], h: S.h[i], r: S.r[i], wood: S.wood[i], foot: S.foot ? S.foot[i] : Math.round(FEET[S.kind[i]] * 255), taper: S.taper ? S.taper[i] : 128 });
const widest = (shape) => shape.reduce((a, b) => Math.max(a, b), 0);
/// Trees that may reach the road at all, worked out from the next road's middle.
function* beside(S, world) {
  for (let i = 0; i < S.n; i++) { const near = world.nearestRoad(S.x[i], S.z[i], 60); if (!near) continue; if (Math.hypot(near.x - S.x[i], near.z - S.z[i]) - 14 > S.r[i] * 1.8 + 3) continue; yield i; }
}
/** Every tree that touches the road: [{ i, kind, over, x, z, h, r }], the worst first. */
export function touching(S, world) {
  const out = [];
  for (const i of beside(S, world)) { const t = treeOf(S, i), shape = outline(t), road = roadAround(world, t.x, t.z, widest(shape)); if (!road.length) continue; const o = over(shape, t.y, road); if (o > 0) out.push({ i, over: o, ...t, kind: KINDS[t.kind] }); }
  return out.sort((a, b) => b.over - a.over);
}

const SLIMMER = [1, .92, .84, .76, .68, .6], BACK = [0, .5, 1, 1.5, 2, 2.5, 3, 4], HIGHER = [0, .08, .16, .24, .32]; // shares of the crown's width; m; share of its height by which the crown starts higher
const WAYS = SLIMMER.flatMap((slim) => BACK.flatMap((back) => HIGHER.map((up) => ({ slim, back, up, cost: (1 - slim) * 4 + back * .35 + up * 3 })))).sort((a, b) => a.cost - b.cost);
/// As the file will hold it, so that what is checked here is what the game reads: places to 0.25 m, heights to 0.1 m, radii to 0.04 m.
const grid = (v, n) => Math.round(v * n) / n, trim = (t, w) => ({ r: w.slim < 1 ? Math.floor(t.r * w.slim * 25) / 25 : t.r, foot: Math.min(255, Math.round(t.foot + w.up * 255)) });
/** Change what touches. -> { S: the trees that stay, moved, trimmed, gone } */
export function clearRoad(S, world, spare = SPARE) {
  const gone = new Set(), count = { moved: 0, trimmed: 0 }, sf = {}, hit = {};
  for (const i of beside(S, world)) {
    const t = treeOf(S, i), shape = outline(t), most = widest(shape), road = roadAround(world, t.x, t.z, most + spare); if (!road.length || over(shape, t.y, road) + spare <= 0) continue;
    let ax = 0, az = 0; for (const [d, , a] of road) { ax -= Math.cos(a) / (1 + d); az -= Math.sin(a) / (1 + d); } const l = Math.hypot(ax, az) || 1; ax /= l; az /= l; // away from the road
    const places = new Map([[0, { x: t.x, y: t.y, z: t.z, road }]]), shapes = new Map(); let way = null;
    for (const w of WAYS) {
      if (w.up && (t.h < 8 || !S.foot)) continue; // only a tall tree has a trunk to show
      if (!places.has(w.back)) { const x = grid(t.x + ax * w.back, 4), z = grid(t.z + az * w.back, 4); world.surface(x, z, 0, 0, sf); const y = footAt(world, x, z, t.h); places.set(w.back, sf.onRoad || Math.abs(y - t.y) > 1 + w.back || (world.collide && world.collide(x, z, .3, hit).hits) ? null : { x, y, z, road: roadAround(world, x, z, most + spare) }); }
      const p = places.get(w.back); if (!p) continue; const k = `${w.slim} ${w.up}`; if (!shapes.has(k)) shapes.set(k, outline({ ...t, ...trim(t, w) }));
      if (over(shapes.get(k), p.y, p.road) + spare <= 0) { way = { ...w, p }; break; }
    }
    if (!way) { gone.add(i); continue; }
    if (way.back) { count.moved++; S.x[i] = way.p.x; S.y[i] = way.p.y; S.z[i] = way.p.z; } if (way.slim < 1 || way.up) count.trimmed++;
    const { r, foot } = trim(t, way); S.r[i] = r; if (way.up) S.foot[i] = foot;
  }
  const keep = [...Array(S.n).keys()].filter((i) => !gone.has(i)), out = { n: keep.length };
  for (const [k, a] of Object.entries(S)) if (k !== 'n') { const w = k === 'rgb' ? 3 : 1; out[k] = new a.constructor(keep.length * w); keep.forEach((i, j) => { for (let q = 0; q < w; q++) out[k][j * w + q] = a[i * w + q]; }); }
  return { S: out, ...count, gone: gone.size };
}

/** clearRoad(), until the trees as the file holds them are clear too: packStand() rounds places more coarsely where they span over 16 km. -> { S, bytes: the new file, null when nothing changed, moved, trimmed, gone } */
export function settle(S, world) {
  const all = { S, bytes: null, moved: 0, trimmed: 0, gone: 0 }, span = (a) => { let lo = Infinity, hi = -Infinity; for (const v of a) { lo = Math.min(lo, v); hi = Math.max(hi, v); } return hi - lo; };
  const step = Math.ceil(Math.max(span(S.x), span(S.z)) / 65500 * 4) / 4, spare = SPARE + (step > .25 ? step * .71 : 0);
  for (let turn = 0; turn < 4; turn++) {
    const done = clearRoad(all.S, world, turn ? SPARE / 4 : spare); if (!done.moved && !done.trimmed && !done.gone) break;
    for (const k of ['moved', 'trimmed', 'gone']) all[k] += done[k]; all.bytes = packStand(done.S); all.S = readStand(cut(all.bytes)); if (!touching(all.S, world).length) break;
  }
  return all;
}

/** The height at which a tree of h metres stands: on the ground one rides on. Beside a road the ground that is drawn (terrain.at) can lie lower; where the foot of the trunk, which goes .04 of the
    tree's height into the ground, would show in the air, the tree stands lower. In 0.1 m, as the file has it. */
function footAt(world, x, z, h) {
  const sf = {}; world.surface(x, z, 0, 0, sf); const y = grid(sf.y, 10), g = world.terrain && world.terrain.at ? world.terrain.at(x, z) : y; return y - .04 * h > g ? Math.floor((g + .04 * h) * 10) / 10 : y;
}
/// Every tree stands on the ground as it is now (near.py changes it after the trees were placed). -> how many moved by 0.1 m or more
export function seat(S, world) {
  let n = 0;
  for (let i = 0; i < S.n; i++) { const y = footAt(world, S.x[i], S.z[i], S.h[i]); if (Math.abs(y - S.y[i]) > .05) { S.y[i] = y; n++; } }
  return n;
}

/** A built level's ground, roads and buildings, as the game has them. dir: the URL of its folder, with a slash at the end. */
export async function levelWorld(dir) {
  const manifest = JSON.parse(readFileSync(new URL('laser.json', dir), 'utf8')), data = await loadWorld({ base: dir.href, dataDir: './', buildings: './buildings.bin', district: 'all', read: async (u) => cut(readFileSync(new URL(u))) });
  if (manifest.city) data.walls = wallsOf(parse(unzip(readFileSync(new URL(manifest.city.file, dir)))).squares);
  return { world: createWorld(data), manifest };
}
export const levelStand = (dir) => readStand(unzip(readFileSync(new URL('stand.bin', dir))));

async function main([name, ...flags]) {
  if (!name) { console.error('Usage: node tools/tracks/clear_road.mjs <track-id | folder> [--check | --seat]'); return 1; }
  const own = new URL(`../../site/v3/game/tracks/${name}/`, import.meta.url), dir = existsSync(new URL('meta.json', own)) ? own : pathToFileURL(resolve(name) + '/');
  const { world, manifest } = await levelWorld(dir), t0 = Date.now(); let S = levelStand(dir);
  if (!flags.includes('--check')) {
    const n = S.n, seated = flags.includes('--seat') ? seat(S, world) : 0, all = settle(S, world); if (seated && !all.bytes) { all.bytes = packStand(S); }
    if (seated) console.log(`[${name}] ${seated.toLocaleString()} trees put on the new ground`);
    if (all.bytes) {
      const gz = gzipSync(all.bytes, { level: 9 }); writeFileSync(new URL('stand.bin', dir), gz); S = levelStand(dir);
      Object.assign(manifest.stand, { bytes: all.bytes.length, gz_bytes: gz.length, count: S.n, woods: S.wood.reduce((a, b) => a + b, 0) }); writeFileSync(new URL('laser.json', dir), JSON.stringify(manifest, null, 1), 'utf8');
    }
    console.log(`[${name}] road kept clear: of ${n.toLocaleString()} trees ${all.moved} moved back, ${all.trimmed} trimmed, ${all.gone} left out, in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  }
  const bad = touching(S, world);
  if (bad.length) { console.error(`[${name}] ${bad.length} trees touch the road. The worst:`); for (const t of bad.slice(0, 5)) console.error(`  ${t.kind} at ${t.x.toFixed(1)}, ${t.z.toFixed(1)}, ${t.h.toFixed(1)} m high: ${t.over.toFixed(2)} m over the road`); return 1; }
  console.log(`[${name}] no tree touches the road`); return 0;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
