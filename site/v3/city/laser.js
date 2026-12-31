/* Beta only: the city measured by laser (spikes/pointcloud). One file holds a small recipe for every building: straight cuts in the building's own
   directions, and on each part a flat, pitched or sloping roof. The picture and the walls you bump into come from the same parts.
     const L = await loadLaser(getBuf);                    throws when anything is missing or broken: the caller then shows today's city
     const group = L.build({ THREE, far, farTint });         takes the place of buildBuildings() in app.js, same userData.lod and userData.dress
     world.trees = await L.trees(world);                   drawing only: the measured trees, for game/render/dress.js. Throws like loadLaser: the game's own trees then stay
     scene.add(await L.roads(THREE, world));               the freeways, see laser_roads.js
     world.overhead = await L.overhead(world);             drawing only: the measured wires and their poles, like the trees
     L.walls()                                             for createWorld(), in the form of game/world/walls.js parseWalls()
   Near the camera every part is drawn; farther out a building is one block, unless its parts differ in height; far away only the roofs, as before. */
import { sample } from '../game/render/sample.js';
import { FILE, BYTES, TREES, TREES_BYTES, ROADS, ROADS_BYTES, WIRES, WIRES_BYTES, GROUND, GROUND_BYTES } from './laser_files.js';
import { Files } from './ground.js';
import { STAND, STAND_BYTES, STAND_FOR } from './stand_files.js';
import { SETS } from './sets.js';
import { PARTS, partsOf } from './made.js';
import { parseSigns } from '../game/world/signs.js';
import { readStand } from '../game/render/trees.js';
import { buildRoads, parseRoads } from './laser_roads.js';
import { FLAT, GABLE_U, GABLE_V, HIP, SHED_U, SHED_V, ROUND, SOLID, COLS, solidOf, wallsOf, rootsOf, parse, fetcher } from './laser_parts.js';
import { realFiles, putRoofs, paintRoofs, plainRoofs, loadReal, seatTrees } from './real.js';
export { COLS, solidOf, unpack, wallsOf, parse } from './laser_parts.js';

const FINE = 750;                      // m: squares nearer to the camera than this get all their parts

/// For farther out: a building whose parts are about equally high and fill their common outline becomes one block; of the others the larger parts stay, as blocks.
export function simple({ parts: P }) {
  const out = []; let i = 0;
  const top = (k) => P[k + 5] + P[k + 6] / 2, HIGH = 35; // solids this tall make the skyline: they keep their shape
  while (i < P.length) {
    let e = i, u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9, area = 0, sum = 0, lo = 1e9, hi = -1e9; const c = Math.cos(P[i + 2]), s = Math.sin(P[i + 2]);
    for (; e < P.length && P[e + 8] === P[i + 8]; e += COLS) {
      const dx = P[e] - P[i], dn = P[i + 1] - P[e + 1], u = dx * c + dn * s, v = -dx * s + dn * c, a = P[e + 3] * P[e + 4], t = top(e);
      u0 = Math.min(u0, u - P[e + 3] / 2); u1 = Math.max(u1, u + P[e + 3] / 2); v0 = Math.min(v0, v - P[e + 4] / 2); v1 = Math.max(v1, v + P[e + 4] / 2); area += a; sum += a * t; if (a > 12) { lo = Math.min(lo, t); hi = Math.max(hi, t); }
    }
    if (hi - lo < 5 && area > .7 * (u1 - u0) * (v1 - v0)) { const u = (u0 + u1) / 2, v = (v0 + v1) / 2; out.push(P[i] + u * c - v * s, P[i + 1] - (u * s + v * c), P[i + 2], u1 - u0, v1 - v0, sum / area, 0, FLAT, P[i + 8]); }
    else for (let k = i; k < e; k += COLS) if (P[k + 7] >= SOLID && P[k + 5] + P[k + 6] > HIGH) out.push(...P.subarray(k, k + COLS)); else if (P[k + 3] * P[k + 4] > .06 * area) out.push(P[k], P[k + 1], P[k + 2], P[k + 3], P[k + 4], top(k), 0, FLAT, P[k + 8]);
    i = e;
  }
  return new Float32Array(out);
}

/// The unpacked file of trees -> { x, z (scene metres), h, r (true metres: height, crown radius) }, and the squares they came in: [x0, y0, first tree, trees].
export function parseTrees(buffer) {
  const dv = new DataView(buffer), u8 = new Uint8Array(buffer); if (dv.getUint32(0, true) !== 0x3152544c) throw new Error('laser trees: not the right file');
  const ns = dv.getUint32(4, true), at = 8 + ns * 12, squares = []; let N = 0; for (let i = 0; i < ns; i++) { const n = dv.getUint32(8 + i * 12 + 8, true); squares.push([dv.getInt32(8 + i * 12, true), dv.getInt32(8 + i * 12 + 4, true), N, n]); N += n; }
  if (u8.length !== at + N * 5) throw new Error('laser trees: cut short');
  const x = new Float32Array(N), z = new Float32Array(N), h = new Float32Array(N), r = new Float32Array(N), row = (k, i) => u8[at + k * N + i];
  for (const [x0, y0, a, n] of squares) for (let i = a, y = 0; i < a + n; i++) { y += row(0, i) | row(1, i) << 8; const w = row(3, i); x[i] = x0 + (row(2, i) | (w & 3) << 8) / 2; z[i] = -(y0 + y / 2); r[i] = (w >> 2) / 2; h[i] = row(4, i) / 2; }
  return { x, z, h, r, squares };
}

/// The trees around a place, on the game's own ground. Over a street a crown ends OVER metres past the curb, like a pruned one, or it would hide the way ahead. A crown often hangs over the street while its trunk is on the sidewalk, so a trunk never stands on a street.
const OVER = .8, SLIM = 1.2; // m; no crown gets narrower than SLIM
export function plantTrees(T, world) {
  const C = 100, cells = new Map(), done = new Map(), sf = {}, hit = {}, key = (a, b) => a * 100003 + b;
  for (let i = 0; i < T.x.length; i++) { const k = key(Math.floor(T.x[i] / C), Math.floor(T.z[i] / C)); let c = cells.get(k); if (!c) cells.set(k, c = []); c.push(i); }
  const street = (x, z) => { world.surface(x, z, 0, 0, sf); return sf.onRoad; };
  function spot(i) { // -> [x, y, z, height, crown radius] in true metres, or null
    let x = T.x[i], z = T.z[i]; street(x, z); const y = sf.y;
    if (sf.onRoad) { let ok = false; for (let d = 1; d <= 5 && !ok; d++) for (let q = 0; q < 8 && !ok; q++) { const a = q * Math.PI / 4, u = T.x[i] + d * Math.cos(a), v = T.z[i] + d * Math.sin(a); if (!street(u, v) && Math.abs(sf.y - y) < 2) { x = u; z = v; ok = true; } } if (!ok) return null; }
    if (world.collide && world.collide(x, z, .3, hit).hits) return null;
    let r = T.r[i], h = T.h[i]; const highCrown = (T.kinds && T.kinds[i] === 12) || (T.foot && T.foot[i] >= 75);
    for (let d = 1; d < r - OVER; d += .5) { let over = false; for (let q = 0; q < 8 && !over; q++) over = street(x + d * Math.cos(q * Math.PI / 4), z + d * Math.sin(q * Math.PI / 4)); if (over) { r = Math.max(Math.min(r, SLIM), d + OVER - .25); if (!highCrown) h = Math.min(h, 4 * r + 2.5); break; } } // a slim crown on a tall tree looks like a spear, except high-canopy redwoods whose crowns arch high overhead
    street(x, z); return [x, sf.y, z, h, r];
  }
  const home = (i) => key(Math.floor(T.x[i] / C), Math.floor(T.z[i] / C)), cell = (k) => { let l = done.get(k); if (!l) done.set(k, l = (cells.get(k) || []).map(spot).filter(Boolean)); return l; };
  return { /** For game/render/trees.js: the trees as measured; where tree i stands, as from near(), or null; its kind, undefined when nobody knows; and how many trees its hectare has. */ list: T, spot, kind: (i) => (T.kinds && T.kinds[i] < 255 ? T.kinds[i] : undefined), crowd: (i) => cells.get(home(i)).length,
    /** From a place to the edge of the next street, m; Infinity: none within 120 m. */ street: (x, z) => { const s = world.nearestRoad ? world.nearestRoad(x, z, 120) : null; return s ? Math.max(0, Math.hypot(s.x - x, s.z - z) - world.graph.edgeHalfW[s.edge]) : Infinity; },
    /** All trees less than `reach` metres away, nearest first. */ near(x, z, reach) {
    const out = []; for (let a = Math.floor((x - reach) / C); a <= Math.floor((x + reach) / C); a++) for (let b = Math.floor((z - reach) / C); b <= Math.floor((z + reach) / C); b++) for (const t of cell(key(a, b))) { const d = (t[0] - x) ** 2 + (t[2] - z) ** 2; if (d < reach * reach) out.push([d, t]); }
    return out.sort((p, q) => p[0] - q[0]).map((p) => p[1]);
  } };
}

/// The unpacked file of wires -> { poles: [x, z, top], wires: [x, y, z, x, y, z] for every straight piece }, true metres.
export function parseWires(buffer) {
  const v = new Int32Array(buffer), poles = [], wires = []; if (v[0] !== 0x3152574c) throw new Error('laser wires: not the right file');
  let o = 3, a = 0, b = 0, c = 0; const next = () => { a += v[o++]; b += v[o++]; c += v[o++]; };
  for (let i = 0; i < v[1]; i++) { next(); poles.push([a / 10, -b / 10, c / 10]); }
  a = b = c = 0; for (let i = 0; i < v[2]; i++) { const n = v[o++]; if (!(n > 1) || o + n * 3 > v.length) throw new Error('laser wires: cut short'); next(); for (let k = 1; k < n; k++) { const p = [a / 10, c / 10, -b / 10]; next(); wires.push([...p, a / 10, c / 10, -b / 10]); } }
  if (o !== v.length) throw new Error('laser wires: odd length'); return { poles, wires };
}

/// What hangs over a place: near(x, z, reach) -> { wires, poles: [x, foot, z, top] }. A pole that would stand on a street or in a wall is left out.
export function hangWires({ poles, wires }, world) {
  const C = 100, sf = {}, hit = {}, key = (x, z) => Math.floor(x / C) * 100003 + Math.floor(z / C), W = new Map(), P = new Map(), put = (m, k, v) => { let l = m.get(k); if (!l) m.set(k, l = []); l.push(v); };
  for (const w of wires) put(W, key((w[0] + w[3]) / 2, (w[2] + w[5]) / 2), w); for (const p of poles) put(P, key(p[0], p[1]), p);
  const stand = new Map(), cell = (k) => { let l = stand.get(k); if (!l) stand.set(k, l = (P.get(k) || []).flatMap(([x, z, top]) => { world.surface(x, z, 0, 0, sf); return sf.onRoad || top < sf.y + 3 || (world.collide && world.collide(x, z, .1, hit).hits) ? [] : [[x, sf.y, z, top]]; })); return l; };
  return { near(x, z, reach) { const out = { wires: [], poles: [] }; for (let a = Math.floor((x - reach) / C); a <= Math.floor((x + reach) / C); a++) for (let b = Math.floor((z - reach) / C); b <= Math.floor((z + reach) / C); b++) { const k = a * 100003 + b, r2 = reach * reach; for (const w of W.get(k) || []) if (((w[0] + w[3]) / 2 - x) ** 2 + ((w[2] + w[5]) / 2 - z) ** 2 < r2) out.wires.push(w); for (const p of cell(k)) if ((p[0] - x) ** 2 + (p[2] - z) ** 2 < r2) out.poles.push(p); } return out; } };
}

/// The unpacked file of streets and ground -> Map(path under site/v3/ -> ArrayBuffer): the same files as in game/data/, on the heights of the laser.
export function parseGround(buffer) {
  const dv = new DataView(buffer); if (dv.getUint32(0, true) !== 0x3142474c) throw new Error('laser ground: not the right file'); const at = 8 + dv.getUint32(4, true), list = Object.entries(JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, at - 8))));
  return new Files(list.map(([name, [o, n]]) => { if (at + o + n > buffer.byteLength) throw new Error('laser ground: cut short'); return [name, buffer.slice(at + o, at + o + n)]; }));
}
const OWN = { FILE, BYTES, TREES, TREES_BYTES, ROADS, ROADS_BYTES, WIRES, WIRES_BYTES, GROUND, GROUND_BYTES };
/** Which files the city is made of: its own, those of another city of cities.js (sets.js), or those of a named variant for trying things (spikes/pointcloud/variant.mjs). */
export async function filesOf(read, name = '') {
  if (!name) return OWN; if (Object.hasOwn(SETS, name)) return SETS[name]; if (!/^[a-z0-9-]{1,40}$/.test(name)) throw new Error('laser city: no such variant');
  const s = JSON.parse(new TextDecoder().decode(await read(`lasercity/try/${name}.json`))), out = {}; for (const k of Object.keys(OWN)) { if (typeof s[k] !== typeof OWN[k] || (typeof s[k] === 'string' && !/^lasercity\/(try\/)?[a-z]+\.[0-9a-f]+\.bin$/.test(s[k]))) throw new Error(`laser city: broken variant ${name}`); out[k] = s[k]; }
  for (const k of ['STAND', 'POLES', 'SIGNS', ...PARTS.map((p) => p.key)]) if (typeof s[k] === 'string' && /^lasercity\/(try\/)?[a-z]+\.[0-9a-f]+\.bin$/.test(s[k]) && s[k + '_BYTES'] > 0) { out[k] = s[k]; out[k + '_BYTES'] = s[k + '_BYTES']; } Object.assign(out, realFiles(s)); return out; // on other streets trees and poles stand elsewhere
}
const laid = new Map(); // city -> its finished ground. app.js hands it in (done() of the files), so that nobody lays the finer one a second time
/** The measured ground, all of its files or an error. read(path) -> ArrayBuffer. If it has finer ground beside the streets: .fine = its versions, for the city's name (made.js), and .plain if that did not load.
    first(files): called as soon as the ground itself is there, before the finer one is asked for.
    before: a promise; the finer ground is asked for only after it, so that it does not hold up what one sees first.
    limit: ms the finer files may take from then on; after that it is as if they had not loaded.
    ridden: false where nobody rides: the finer ground is then only named, because cars, buses and city skaters stay on the streets. */
export const loadLaserGround = async (read, name = '', { ridden = true, first = null, before = null, limit = 0 } = {}) => { const F = await filesOf(read, name), get = fetcher(read), files = parseGround(await get(F.GROUND, F.GROUND_BYTES)); if (F.NEAR) first?.(files); if (F.NEAR) { files.done = (terrain) => { laid.set(name, terrain); }; files.fine = ['NEAR', 'PATCH'].map((k) => /([0-9a-f]+)\.bin$/.exec(F[k])[1]).join('.'); if (ridden) try { await before; const both = Promise.all([get(F.PATCH, F.PATCH_BYTES), get(F.NEAR, F.NEAR_BYTES)]); let clock; const [patch, near] = await (limit ? Promise.race([both, new Promise((_, no) => { clock = setTimeout(() => no(new Error('too slow')), limit); })]).finally(() => clearTimeout(clock)) : both); files.set(F.patch, patch).set('near', near); } catch (e) { console.warn('finer ground left out:', e); files.plain = true; } } return files; }; // near: cliffs (real.js), laid over it in app.js

/// A level's houses, with the colors of their roofs if it has them (tools/tracks/roofs.py); null without houses.
export async function loadHouses(get, manifest, prefix = '') {
  if (!manifest || !manifest.city) return null; const R = manifest.roofs, city = parse(await get(prefix + manifest.city.file, manifest.city.bytes));
  if (R) await get(prefix + R.file, R.bytes).then((b) => putRoofs(city.squares, b)).catch((e) => { for (const q of city.squares) delete q.roof; console.warn('roof colors left out:', e); });
  return city;
}
/** Load optional Laser City layers (city.bin LCT1, trees.bin LTR1) for a generalized track manifest (laser.json). */
export async function loadTrackLaser(read, manifest, prefix = '') {
  const get = fetcher(read);
  const city = await loadHouses(get, manifest, prefix);
  let walls = null;
  return {
    manifest,
    city,
    walls: () => (city ? (walls || (walls = wallsOf(city.squares))) : null),
    build: (o) => (city ? build(city.squares, o) : null),
    trees: async (world) => {
      if (world.greens && manifest && manifest.stand) {
        try { return { stand: readStand(await get(prefix + manifest.stand.file, manifest.stand.bytes)) }; } catch (e) { console.warn('track standing trees fallback:', e); }
      }
      return manifest && manifest.trees ? plantTrees(parseTrees(await get(prefix + manifest.trees.file, manifest.trees.bytes)), world) : null;
    },
  };
}

/** read(path) -> ArrayBuffer, as getBuf() in app.js */
export async function loadLaser(read, name = '') {
  const fresh = fetcher(read), F = await filesOf(read, name); let trees = null; // the trees are asked for twice: to be solid (made.js) and to be drawn
  const get = (file, bytes) => (file === F.STAND ? trees ||= fresh(file, bytes).catch((e) => { trees = null; throw e; }) : fresh(file, bytes));
  const city = parse(await get(F.FILE, F.BYTES)); let walls = null; if (F.ROOFS) await get(F.ROOFS, F.ROOFS_BYTES).then((b) => putRoofs(city.squares, b)).catch((e) => { for (const q of city.squares) delete q.roof; console.warn('roof colors left out:', e); });
  let own = null; const real = F.ROOFS ? () => own || (own = loadReal({ F, get, read, ground: laid.get(name) })) : null; // the ground's color, cliffs and bushes
  return { ...city, real, name, files: F, parts: () => partsOf(F, get), poles: F.POLES && [F.POLES, F.POLES_BYTES], signs: F.SIGNS ? async () => parseSigns(await get(F.SIGNS, F.SIGNS_BYTES)) : null, walls: () => walls || (walls = wallsOf(city.squares)), build: (o) => build(city.squares, o), trees: async (world) => {
    const stand = F.STAND ? [F.STAND, F.STAND_BYTES] : STAND_FOR.join() === [F.FILE, F.GROUND, F.TREES].join() && [STAND, STAND_BYTES];
    if (world.greens && stand) try { const S = readStand(await get(...stand).catch(() => get(...stand))); trees = null; return { stand: real ? seatTrees(S, await real().then(async (R) => ({ ground: R.ground, before: await R.before() }))) : S }; // tried twice: working it out here takes long
    } catch (e) { console.warn('standing trees left out:', e); }
    return plantTrees(parseTrees(await get(F.TREES, F.TREES_BYTES)), world); }, roads: async (THREE, world) => buildRoads(THREE, parseRoads(await get(F.ROADS, F.ROADS_BYTES)), world), overhead: async (world) => hangWires(parseWires(await get(F.WIRES, F.WIRES_BYTES)), world) };
}

/* ------------------------------------------------------------------ the picture */
/** The same shape with every corner once, and a list of who uses it. */
export function shared(THREE, g) {
  const list = Object.entries(g.attributes), n = g.attributes.position.count, seen = new Map(), kept = [], index = new Uint16Array(n);
  for (let i = 0; i < n; i++) { const key = list.map(([, a]) => a.array.slice(i * a.itemSize, (i + 1) * a.itemSize).join()).join(); let k = seen.get(key); if (k === undefined) { seen.set(key, k = kept.length); kept.push(i); } index[i] = k; }
  const out = new THREE.BufferGeometry(); for (const [name, a] of list) { const to = new a.array.constructor(kept.length * a.itemSize); kept.forEach((i, k) => to.set(a.array.subarray(i * a.itemSize, (i + 1) * a.itemSize), k * a.itemSize)); out.setAttribute(name, new THREE.BufferAttribute(to, a.itemSize)); }
  out.setIndex(new THREE.BufferAttribute(index, 1)); out.boundingSphere = g.boundingSphere; return out;
}
/* Nobody sees more than two walls of a box, and its roof. So it brings those three faces, and the shader turns each wall to the side the camera is on (normal.y = -.6 marks such a wall): the same picture from 12 corners instead of 30.
   On a phone most of the time for a city street went into the corners of its buildings (docs/architecture/webgpu.md). */
const TURN = `void turned(inout vec3 p, inout vec3 n) {
  if (n.y < -.5) {
    n.y = 0.; vec3 to = cameraPosition - (modelMatrix * instanceMatrix[3]).xyz, along = mat3(modelMatrix) * (n.x > .5 ? instanceMatrix[0].xyz : instanceMatrix[2].xyz);
    if (dot(to, along) < 0.) { p.xz = -p.xz; n.xz = -n.xz; }
  }
}
`;
const turning = (s) => { s.vertexShader = TURN + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 turnedAt = position, objectNormal = normal; turned(turnedAt, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = turnedAt;'); };
/** old: every triangle brings its own corners and a box all its faces, as before 2026-12-29. */
function shapes(THREE, old = false) {
  const geo = (p, n) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return g; };
  const make = (...faces) => { const P = [], N = []; for (const [n, ...v] of faces) for (let i = 2; i < v.length; i++) for (const q of [v[0], v[i - 1], v[i]]) { P.push(...q); N.push(...n); } return geo(P, N); };
  /* Roofs stand on y = .5, because the wall shader sends everything lower into the ground. Their normals are not of length 1 on purpose: it stretches them with the
     part, and takes a face for a roof when y is over .7. u = x, v = -z, as the recipes count. */
  /* A solid: up to five bands from the foot to the middle, bent by the shader (BEND): wall, three for a dome's curve (one if `straight`), top. position: a spot on the outline, and which ring; normal: the side it belongs to (round ones: the angle, and 2), and which band */
  const bent = (n, curved, straight = false) => { const P = [], N = []; for (const band of straight ? [0, 1, 4] : [0, 1, 2, 3, 4]) for (let i = 0; i < n; i++) { const next = straight && band === 1 ? 4 : band + 1; const at = (k) => (curved ? [Math.cos(k * 2 * Math.PI / n), Math.sin(k * 2 * Math.PI / n)] : [[1, -1], [1, 1], [-1, 1], [-1, -1]][k % 4]), v = (k, r) => { const [x, z] = at(k); P.push(x, r, z); N.push(...(curved ? [k * 2 * Math.PI / n, band, 2] : [[1, band, 0], [0, band, 1], [-1, band, 0], [0, band, -1]][i])); }; v(i, band); v(i + 1, next); v(i + 1, band); if (band < 4) { v(i, band); v(i, next); v(i + 1, next); } } /* the top ends in one point */ const g = geo(P, N); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .5, 0), .87); return g; };
  const a = .5, b = 1.5, A = [-.5, a, .5], B = [.5, a, .5], C = [.5, a, -.5], D = [-.5, a, -.5], ring = Array.from({ length: 12 }, (_, i) => [Math.cos(i * Math.PI / 6) / 2, Math.sin(i * Math.PI / 6) / 2]);
  const all = {
    solid: bent(4, false), solid_straight: bent(4, false, true), round_solid: bent(16, true), round_straight: bent(16, true, true), round_small: bent(8, true), round_plain: bent(8, true, true),
    box: make([[0, 0, 1], [-.5, 0, .5], [.5, 0, .5], [.5, 1, .5], [-.5, 1, .5]], [[0, 0, -1], [.5, 0, -.5], [-.5, 0, -.5], [-.5, 1, -.5], [.5, 1, -.5]], [[1, 0, 0], [.5, 0, .5], [.5, 0, -.5], [.5, 1, -.5], [.5, 1, .5]], [[-1, 0, 0], [-.5, 0, -.5], [-.5, 0, .5], [-.5, 1, .5], [-.5, 1, -.5]], [[0, 1, 0], [-.5, 1, .5], [.5, 1, .5], [.5, 1, -.5], [-.5, 1, -.5]]),
    gable: make([[0, 1, 2], A, B, [.5, b, 0], [-.5, b, 0]], [[0, 1, -2], C, D, [-.5, b, 0], [.5, b, 0]], [[1, 0, 0], B, C, [.5, b, 0]], [[-1, 0, 0], D, A, [-.5, b, 0]]), // the ridge runs along the width
    shed: make([[-1, 1, 0], A, [.5, b, .5], [.5, b, -.5], D], [[1, 0, 0], B, C, [.5, b, -.5], [.5, b, .5]], [[0, 0, 1], A, B, [.5, b, .5]], [[0, 0, -1], C, D, [.5, b, -.5]]), // rises along the width
    round: make(...ring.map(([x, z], i) => { const [p, q] = ring[(i + 11) % 12]; return [[x + p, 0, z + q], [x, 0, z], [p, 0, q], [p, 1, q], [x, 1, z]]; }), [[0, 1, 0], ...[...ring].reverse().map(([x, z]) => [x, 1, z])]),
    hip(k) { // the ridge as long as width minus depth; k = depth / width, 1 = a pyramid
      const r = Math.max(0, .5 - k / 2), R = [r, b, 0], L = [-r, b, 0]; return make([[0, 1, 2], A, B, R, L], [[0, 1, -2], C, D, L, R], [[2 / k, 1, 0], B, C, R], [[-2 / k, 1, 0], D, A, L]); },
    far: (() => { const y = (v, w) => [[-w, v, w], [w, v, w], [w, v, -w], [-w, v, -w]], g = make([[0, 1, 0], ...y(1, .5)], [[0, 1, 0], ...y(.01, .75)]); g.setAttribute('color', new THREE.Float32BufferAttribute([...new Array(18).fill(1), ...new Array(18).fill(.3)], 3)); return g; })(), // roof and a dark patch for the shade at its foot, as in app.js
  };
  if (old) return all; all.box = make([[0, -.6, 1], [-.5, 0, .5], [.5, 0, .5], [.5, 1, .5], [-.5, 1, .5]], [[1, -.6, 0], [.5, 0, .5], [.5, 0, -.5], [.5, 1, -.5], [.5, 1, .5]], [[0, 1, 0], [-.5, 1, .5], [.5, 1, .5], [.5, 1, -.5], [-.5, 1, -.5]]);
  const hip = all.hip; for (const k in all) if (k !== 'hip') all[k] = shared(THREE, all[k]); all.hip = (k) => shared(THREE, hip(k)); return all;
}

const BEND = `attribute vec4 aCap; // share, power, profile, height of the rim (whole height = 1)
void bend(out vec3 p, out vec3 n) {
  vec2 d = position.xz, g = normal.xz; float t = aCap.x, lo = aCap.w, r = position.y, band = normal.y, q = 1., h = 0.;
  if (normal.z > 1.5) { vec2 a = max(abs(d), vec2(1e-4)); float P = aCap.y; d /= pow(pow(a.x, P) + pow(a.y, P), 1. / P); g = sign(d) * pow(max(abs(d), vec2(1e-4)), vec2(P - 1.)); }
  n = vec3(0., 1., 0.); bool wall = band < .5;
  if (aCap.z > 1.5) { if (r > .5) h = r < 2.5 ? 1. : lo; if (r > 1.5) q = t; if (band > 1.5 && band < 2.5) { n = vec3(-g.x, 0., -g.y); } }
  else {
    vec3 f = clamp(vec3(r, band, band + 1.) - 1., 0., 3.) * .5235988, s = 1. - cos(f), e = aCap.z > .5 ? sin(f) : s; // along the profile: this corner, and both ends of its band
    if (r > .5) { q = 1. - (1. - t) * s.x; h = lo + (1. - lo) * e.x; }
    float run = (1. - t) * (s.z - s.y); if (band > .5 && band < 3.5) { if (run > 1e-4) n = vec3(2. * g * (1. - lo) * (e.z - e.y) / run, 1.).xzy; else wall = true; }
  }
  if (wall) n = vec3(g.x, 0., g.y);
  if (r > 4.5) q = 0.;
  p = vec3(d.x * q * .5, h, d.y * q * .5);
}
`;

/** The app's wall material, with one colour for all parts of a building: they take it from the building's spot (aHome), not from their own. */
export function together(mat, roof = false, solid = false) {
  if (!mat.isShaderMaterial || !mat.vertexShader.includes('instanceMatrix[3].xz')) return mat;
  const m = mat.clone(); m.uniforms = mat.uniforms; m.vertexShader = 'attribute vec2 aHome;\n' + mat.vertexShader.replaceAll('instanceMatrix[3].xz', 'aHome');
  if (solid) {
    const put = (a, b) => { if (!m.vertexShader.includes(a)) throw new Error('laser city: the wall shader has changed'); m.vertexShader = m.vertexShader.replace(a, b); };
    put('void main(){', `${BEND}void main(){`); put('vec3 p = position, n = normal;', 'vec3 p, n; bend(p, n);'); put('if (p.y < .5)', 'if (position.y < .5)'); put('step(.7, abs(normal.y))', 'step(.6, abs(n.y))');
    put('(abs(normal.x) > .5 ? p.z * sc.z : p.x * sc.x)', '(normal.z > 1.5 ? normal.x * (sc.x + sc.z) * .25 : abs(normal.x) > .5 ? p.z * sc.z : p.x * sc.x)');
  }
  if (!roof && !solid && m.vertexShader.includes('vec3 p = position, n = normal;')) m.vertexShader = m.vertexShader.replace('void main(){', `${TURN}void main(){`).replace('vec3 p = position, n = normal;', 'vec3 p = position, n = normal; turned(p, n);');
  if (roof || solid) m.vertexShader = m.vertexShader.replace('vRoofAt = p.xz * sc.xz; vSize = sc.xzy;', 'vRoofAt = vec2(0.); vSize = vec3(5.9, 5.9, sc.y);'); // no rim and no machines on a pitched roof
  // the wall under a gable: no windows, no shopfront, no light from the street. As "very tall" it also goes where a modelled landmark stands (LANDMARK_CUTS)
  if (roof) m.vertexShader = m.vertexShader.replace(/\}\s*$/, '  vUv.y = 22.2; vTop = 1000.;\n}');
  return m;
}

/// Far away only roofs are drawn: theirs in their own color, as the wall material shows them on the map.
function farRoofs(THREE, m, warm) { const o = m.instanceColor.array.slice(), R = m.userData.roofs; for (let i = 0; i < o.length; i += 3) if (R[i]) for (let c = 0; c < 3; c++) o[i + c] = warm ? (R[i + c] / 255) ** 2.2 : o[i + c] * .15 + (R[i + c] / 255) ** 2.2 * .68; return new THREE.InstancedBufferAttribute(o, 3); }
/// old: corners and faces as before 2026-12-29 (&corners=old in the address), to time the difference.
/// later: start empty; the squares come one by one through userData.add(square) (overworld_build.js), and there are no numbers for the bus camera.
/// steps: start empty too; userData.grow is then a generator that adds one square a step, the nearest to steps = [x, z] first, and ends with everything the other way has.
/// ground(x, z): the lowest ground drawn at a place (world.foot); every wall then goes down into it. Without it they end at the measured foot, and dress() brings a material that takes them SINK deeper.
export function build(squares, { THREE, far: lod = true, farTint = .92, warm = false, tall = false, ground = null, later = false, steps = null, old = false, roofs = squares.some((q) => q.roof) }) {
  const G = shapes(THREE, old), group = Object.assign(new THREE.Group(), { name: 'buildings' }), tiles = [], M = new THREE.Matrix4(), Q = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), size = new THREE.Vector3();
  const lo = new THREE.Color(warm ? 0xb5a694 : 0x56647f), hi = new THREE.Color(warm ? 0xe8e3d8 : 0xaabcdf), col = new THREE.Color(), hips = [.2, .4, .6, .8, 1].map((k) => [k, G.hip(k)]);
  let wall = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: warm ? 0x050504 : 0x0b1224 }), slope = warm ? new THREE.MeshLambertMaterial({ color: 0x8f7a68, emissive: 0x040302 }) : wall, solid = new THREE.MeshLambertMaterial({ color: warm ? 0xf2eee6 : 0xffffff, emissive: warm ? 0x060605 : 0x0b1224 }); const matFar = wall.clone(); matFar.color.setScalar(farTint); matFar.vertexColors = true; matFar.polygonOffset = true; matFar.polygonOffsetFactor = matFar.polygonOffsetUnits = -1;
  wall.onBeforeCompile = turning; solid.onBeforeCompile = (s) => { s.vertexShader = BEND + s.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 bentAt, objectNormal; bend(bentAt, objectNormal);').replace('#include <begin_vertex>', 'vec3 transformed = bentAt;'); }; // until dress(): the plain look
  if (warm && roofs) for (const m of [wall, slope, solid]) plainRoofs(m, m === slope); // a level has no dress()
  const tint = (h, k) => col.copy(lo).lerp(hi, Math.pow(Math.min(1, Math.max(0, (h - 6) / 90)), .7)).multiplyScalar(.9 + .2 * ((k * 2654435761 >>> 8) % 1000) / 1000); // as in app.js

  function mesh(list, geometry, home, pitched, caps = null, paint = null) { // list: [x, y, z, angle, w, h, d, building, height for the colour]
    const g = new THREE.BufferGeometry(); g.setAttribute('position', geometry.attributes.position); g.setAttribute('normal', geometry.attributes.normal); g.setIndex(geometry.index); const at = new Float32Array(list.length * 2), own = paint && new Uint8Array(list.length * 3), m = new THREE.InstancedMesh(g, caps ? solid : pitched ? slope : wall, list.length); g.boundingSphere = geometry.boundingSphere; if (caps) g.setAttribute('aCap', new THREE.InstancedBufferAttribute(new Float32Array(caps.flat()), 4));
    list.forEach((p, i) => { M.compose(pos.set(p[0], p[1], p[2]), Q.setFromAxisAngle(UP, p[3]), size.set(p[4], p[5], p[6])); m.setMatrixAt(i, M); m.setColorAt(i, tint(p[8], p[7])); at[i * 2] = home[p[7] * 2]; at[i * 2 + 1] = home[p[7] * 2 + 1]; if (own) for (let c = 0; c < 3; c++) own[i * 3 + c] = paint[p[7] * 3 + c]; });
    if (own) { g.setAttribute('aRoof', new THREE.InstancedBufferAttribute(own, 3, true)); m.userData.roofs = own; }
    g.setAttribute('aHome', new THREE.InstancedBufferAttribute(at, 2)); m.userData.pitched = pitched; m.userData.solid = !!caps; m.computeBoundingSphere(); m.matrixAutoUpdate = false; m.visible = false; return m;
  }
  function meshes(P, { home, foot, roof = null }) {
    const caps = { solid: [], solid_straight: [], round_solid: [], round_straight: [], round_small: [], round_plain: [] }, L = { ...Object.fromEntries(Object.keys(caps).map((k) => [k, []])), box: [], gable: [], shed: [], round: [], 0: [], 1: [], 2: [], 3: [], 4: [] }, tall = new Map(), H = Math.PI / 2;
    for (let k = 0; k < P.length; k += COLS) tall.set(P[k + 8], Math.max(tall.get(P[k + 8]) || 0, P[k + 5] + P[k + 6] / 2));
    const roots = ground && rootsOf(P, foot, ground);
    for (let k = 0; k < P.length; k += COLS) {
      const [x, z, an, w, d, h, r, t, id] = P.subarray(k, k + COLS), y = foot[id], deep = roots ? roots[k / COLS] : 0, put = (to, y0, a, W, hh, D) => L[to].push([x, y0, z, a, W, hh, D, id, tall.get(id)]), eaves = h + Math.min(0, r), up = Math.abs(r);
      if (t >= SOLID) { const s = solidOf(t), small = Math.max(w, d) < 8, to = s.power > 5 ? (s.profile ? 'solid' : 'solid_straight') : s.profile ? (small ? 'round_small' : 'round_solid') : small ? 'round_plain' : 'round_straight'; put(to, y - deep, an, w, h + r + deep, d); caps[to].push([s.share, s.power, s.profile, (h + deep) / (h + r + deep)]); continue; }
      put(t === ROUND ? 'round' : 'box', y - deep, an, w, Math.max(.5, eaves) + deep, d); if (!up || t === ROUND) continue; const y0 = y + eaves - up / 2;
      if (t === GABLE_U) put('gable', y0, an, w, up, d); else if (t === GABLE_V) put('gable', y0, an + H, d, up, w);
      else if (t === SHED_U) put('shed', y0, r > 0 ? an : an + Math.PI, w, up, d); else if (t === SHED_V) put('shed', y0, r > 0 ? an + H : an - H, d, up, w);
      else if (t === HIP) { const long = w >= d, q = Math.min(4, Math.max(0, Math.round((long ? d / w : w / d) * 5) - 1)); put(q, y0, long ? an : an + H, long ? w : d, up, long ? d : w); }
    }
    return Object.entries(L).filter(([, l]) => l.length).map(([k, l]) => mesh(l, k in G ? G[k] : hips[k][1], home, k !== 'box' && k !== 'round' && !caps[k], caps[k], roof));
  }

  const add = (q) => {
    const plain = simple(q); if (!plain.length) return; const near = meshes(plain, q); let hmax = 0, ymin = Infinity; for (let k = 0; k < plain.length; k += COLS) { hmax = Math.max(hmax, plain[k + 5] + (plain[k + 7] >= SOLID ? plain[k + 6] : 0)); ymin = Math.min(ymin, q.foot[plain[k + 8]] || 0); } for (const m of near) { m.visible = true; group.add(m); }
    const t = { x0: q.x0, x1: q.x0 + 500, z0: -q.y0 - 500, z1: -q.y0, yBase: Number.isFinite(ymin) ? ymin : 0, near, far: [], isFar: false, hmax, plain: near, q, fine: null };
    if (lod) for (const m of near) { const f = new THREE.InstancedMesh(G.far, matFar, m.count); f.instanceMatrix = m.instanceMatrix; f.instanceColor = m.userData.roofs ? farRoofs(THREE, m, warm) : m.instanceColor; f.boundingSphere = m.boundingSphere; f.matrixAutoUpdate = false; f.visible = false; group.add(f); t.far.push(f); }
    tiles.push(t);
  };
  if (later) group.userData.add = add; else if (!steps) squares.forEach(add);
  const swap = (t, to) => { for (const m of t.near) m.visible = false; t.near = to; for (const m of to) m.visible = !t.isFar && !t.isCut; };
  /// Give the squares around the camera all their parts, at most one new square a call; take them away again behind it. true = the picture changed.
  group.userData.refine = (c) => {
    let next = null, best = FINE, changed = false;
    for (const t of tiles) {
      const d = Math.hypot(Math.max(t.x0 - c.x, 0, c.x - t.x1), Math.max(t.z0 - c.z, 0, c.z - t.z1), tall ? Math.max(0, c.y - t.yBase * group.scale.y) : c.y) /* tall: a level may lie 1,300 m up */;
      if (t.fine && d > FINE * 1.3) { swap(t, t.plain); for (const m of t.fine) { group.remove(m); m.geometry.deleteAttribute('position'); m.geometry.deleteAttribute('normal'); m.geometry.setIndex(null); m.geometry.dispose(); m.dispose(); } t.fine = null; changed = true; }
      else if (!t.fine && d < best) { best = d; next = t; }
    }
    if (next) { next.fine = meshes(next.q.parts, next.q); for (const m of next.fine) group.add(m); swap(next, next.fine); changed = true; }
    return changed;
  };
  const wear = (a, b, c) => { wall = a; slope = b; solid = c; for (const t of tiles) for (const m of [...t.plain, ...(t.fine || [])]) m.material = m.userData.solid ? solid : m.userData.pitched ? slope : wall; }, bare = [wall, slope, solid]; let worn = bare, model = null;
  /// Pitched roofs are only drawn near the street. For their shaders, before anyone comes near (sample.js).
  let samples = []; const early = () => { for (const o of samples) { group.remove(o); o.geometry.dispose(); o.dispose(); } const at = { position: 3, normal: 3, aHome: [2, 'each'] }; samples = [at, { position: 3, normal: 3, aRoof: [3, 'each', Uint8Array, true], aHome: [2, 'each'] }].map((l) => sample(THREE, slope, l, { index: true, many: true, tint: true })); group.add(...samples); };
  group.userData.dress = (boxMat) => { worn = [together(boxMat), together(boxMat, true), together(boxMat, false, true)]; if (squares.some((q) => q.roof)) worn.forEach(paintRoofs); if (!model) wear(...worn); early(); };
  /// Only the shapes: a bright model without paint and windows, to judge them by (play/world.js).
  group.userData.plain = (on) => { if (!!model === !!on) return; if (on) { model = [bare[0].clone(), null, bare[2].clone()]; model[1] = model[0]; model[0].onBeforeCompile = bare[0].onBeforeCompile; model[2].onBeforeCompile = bare[2].onBeforeCompile; for (const m of [model[0], model[2]]) { m.color.setScalar(2.1); m.emissive.set(0x1c2230); } wear(...model); } else { const old = model; model = null; wear(...worn); old[0].dispose(); old[2].dispose(); } };
  group.userData.lod = tiles;
  const numbers = () => { // for the bus camera (skate.js): numbers in the form of buildings.bin, in plain metres
    const P = squares.map((q) => ({ q, p: simple(q) })), n = P.reduce((s, { p }) => s + p.length / COLS, 0), c = { nb: n, np: 0, xyQ: 1, hQ: 1, wdQ: 1, pnv: [], pv: [], pb: [], ph: [] }; for (const k of ['cx', 'cn', 'bw', 'bd', 'ba', 'bb', 'bh']) c[k] = new Float32Array(n);
    let i = 0; for (const { p, q } of P) for (let k = 0; k < p.length; k += COLS, i++) { c.cx[i] = p[k]; c.cn[i] = -p[k + 1]; c.ba[i] = p[k + 2] * 256 / Math.PI; c.bw[i] = p[k + 3]; c.bd[i] = p[k + 4]; c.bh[i] = p[k + 5] + (p[k + 7] >= SOLID ? p[k + 6] : 0); c.bb[i] = q.foot[p[k + 8]]; }
    group.userData.col = c;
  };
  const away = (q) => Math.hypot(q.x0 + 250 - steps[0], -q.y0 - 250 - steps[1]);
  if (steps) group.userData.grow = (function* () { for (const q of [...squares].sort((a, b) => away(a) - away(b))) { add(q); yield; } numbers(); })(); else if (!later) numbers();
  return group;
}
