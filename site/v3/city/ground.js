/* The ground of the whole city, one for the map and for the street: read from the game's height files, which already lie under the pavement, so streets
   and buildings stand right from the first picture and stay put on the way down. No DOM; three.js is handed in. */
import { withNear } from '../game/world/near.js';
import { parseTerrain, makeTerrain, patchwork } from '../game/world/terrain.js';

const CITY = 'game/data/terrain_city.bin', FINE = ['game/data/terrain_potrero.bin', 'game/data/terrain_ggh.bin']; // the finer ones are laid over the first
const STEP = 60, REACH = 20, SINK = 0.5; // the drawn grid (m). Each point goes as low as the ground REACH metres around it, less SINK (m), so a slope never cuts through a street
const SEA = 0.6;                         // below this it is water (m)

/** Files that are here already: path -> buffer. A published page asks for game/data/ files by an address with ?v=... behind it (live_ci/stamp_version.py), and must find them here all the same:
    else it takes the old city's streets and ground from the server without a word. */
const plain = (path) => path.replace(/^\.\//, '').replace(/\?.*$/, '');
export class Files extends Map {
  get(path) { return super.get(plain(path)); } has(path) { return super.has(plain(path)); } set(path, buffer) { return super.set(plain(path), buffer); } delete(path) { return super.delete(plain(path)); }
}
/// Reads from files (a promise of Files, or of null), and what is not among them with read(path).
export const readFrom = (files, read) => async (path) => { const own = await files, had = own && own.get(path); if (own && !had) console.warn(`map file not in the measured city: ${path}`); return had || read(path); }; // tools/release_play.cjs looks for these words before every release

/** read(path) -> ArrayBuffer. Resolves to { terrain, at(x, z), files }: true metres; files = path -> buffer, so that nobody fetches them again. */
/// near: true cliffs for a part of it (city/real.js), or null. lazy: laid only where somebody asks, for a server with little memory (near.js).
export async function loadGround(read, near = null, { lazy = false } = {}) {
  const names = [CITY, ...FINE], got = await Promise.all(names.map((n) => (n === CITY ? read(n) : read(n).catch((e) => { console.warn(e); return null; })))); // without a finer one the city's own ground does
  const [city, ...rest] = got.map((b) => b && parseTerrain(b)), fine = rest.filter(Boolean); let terrain = fine.length ? patchwork(city, fine) : makeTerrain(city); terrain.city = city;
  if (near) { terrain = await withNear(terrain, near, { lazy }); terrain.near.walks = true; } // walks: the streets there keep their sidewalks (game/world/index.js)
  return { terrain, at: (x, z) => { const y = terrain.at(x, z); return y === y ? y : 0; }, files: new Files(names.map((n, i) => [n, got[i]]).filter((f) => f[1])) };
}

const TUNNEL = 2, CLEAR = 0.3;           // graph.edgeFlags bit; how far below the pavement the drawn ground stays (m)
/* the drawn grid is coarse, so a street in a dip can end up under it: lower the three corners of any triangle that a street point pokes under */
function bedStreets(y, ni, nj, g) {
  const under = (x, z, top) => {
    const fi = x / STEP, fj = -z / STEP, i = Math.floor(fi), j = Math.floor(fj); if (i < 0 || j < 0 || i >= ni - 1 || j >= nj - 1) return;
    const u = fi - i, v = fj - j, a = i * nj + j, b = a + nj, far = u + v > 1; // split as in the index below
    const h = far ? y[b + 1] + (1 - u) * (y[a + 1] - y[b + 1]) + (1 - v) * (y[b] - y[b + 1]) : y[a] + u * (y[b] - y[a]) + v * (y[a + 1] - y[a]), d = h - top;
    if (d > 0) { if (far) y[b + 1] -= d; else y[a] -= d; y[b] -= d; y[a + 1] -= d; }
  };
  for (let e = 0; e < g.nEdges; e++) {
    if (g.edgeFlags[e] & TUNNEL) continue; const w = g.edgeHalfW[e] + 2;
    for (let p = g.polyOff[e]; p < g.polyOff[e + 1] - 1; p++) {
      const dx = g.px[p + 1] - g.px[p], dy = g.py[p + 1] - g.py[p], dz = g.pz[p + 1] - g.pz[p], l = Math.hypot(dx, dz) || 1, n = Math.max(1, Math.ceil(l / 8)), nx = -dz / l * w, nz = dx / l * w;
      for (let k = 0; k <= n; k++) { const t = k / n, x = g.px[p] + dx * t, z = g.pz[p] + dz * t, top = g.py[p] + dy * t - CLEAR; under(x, z, top); under(x + nx, z + nz, top); under(x - nx, z - nz, top); }
    }
  }
}

/** What is drawn of it: { geometry, step, ni, nj }, with the vertical stretch `ex` in the points. Point (i, j) is at x = i * step, z = -j * step.
    With the street graph (world/roads.js parseRoads) the ground follows the hills and gives way only under the streets themselves. */
export function groundGeometry(THREE, { terrain, at }, ex, graph = null) {
  const ni = Math.floor((terrain.nx - 1) * terrain.cell / STEP) + 1, nj = Math.floor((terrain.nz - 1) * terrain.cell / STEP) + 1, r = REACH, W = (terrain.nx - 1) * terrain.cell, H = (terrain.nz - 1) * terrain.cell; // beyond the edge there is no ground: at() says 0 there, which would lay the edge into the sea
  const pos = new Float32Array(ni * nj * 3), idx = new Uint32Array((ni - 1) * (nj - 1) * 6);
  const y = new Float32Array(ni * nj);
  for (let i = 0, k = 0; i < ni; i++) for (let j = 0; j < nj; j++, k++) {
    const x = i * STEP, z = -j * STEP, a = at(x, z);
    y[k] = a < SEA ? Math.min(a, 0) : (graph ? a : Math.min(a, at(Math.max(x - r, 0), z), at(Math.min(x + r, W), z), at(x, Math.max(z - r, -H)), at(x, Math.min(z + r, 0)))) - SINK;
  }
  if (graph) bedStreets(y, ni, nj, graph);
  for (let i = 0, k = 0; i < ni; i++) for (let j = 0; j < nj; j++, k++) { pos[k * 3] = i * STEP; pos[k * 3 + 1] = y[k] * ex; pos[k * 3 + 2] = -j * STEP; }
  for (let i = 0, n = 0; i < ni - 1; i++) for (let j = 0; j < nj - 1; j++) { const a = i * nj + j, b = a + nj; idx.set([a, b, a + 1, b, b + 1, a + 1], n); n += 6; }
  const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setIndex(new THREE.BufferAttribute(idx, 1));
  geometry.setAttribute('aRoad', new THREE.BufferAttribute(new Uint8Array(ni * nj).fill(99), 1)); // game/render/city.js: how far the nearest street is
  geometry.computeVertexNormals(); return { geometry, step: STEP, ni, nj };
}

/** Where buildings stand on it, true metres: mean(x, z, w, d, angle) for a box, ringMean(points) for an outline. */
export function footings({ at }) {
  return {
    mean(x, z, w, d, a) {
      const c = Math.cos(a) / 2, s = Math.sin(a) / 2, x1 = c * w + s * d, z1 = -s * w + c * d, x2 = -c * w + s * d, z2 = s * w + c * d;
      return (at(x + x1, z + z1) + at(x + x2, z + z2) + at(x - x2, z - z2) + at(x - x1, z - z1)) / 4;
    },
    ringMean(ring) { let s = 0; for (const q of ring) s += at(q.x, q.y); return s / ring.length; },
  };
}
