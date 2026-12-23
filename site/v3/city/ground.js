/* The ground of the whole city, one for the map and for the street: read from the game's height files, which already lie under the pavement, so streets
   and buildings stand right from the first picture and stay put on the way down. No DOM; three.js is handed in. */
import { parseTerrain, makeTerrain, patchwork } from '../game/world/terrain.js';

const CITY = 'game/data/terrain_city.bin', FINE = ['game/data/terrain_potrero.bin', 'game/data/terrain_ggh.bin']; // the finer ones are laid over the first
const STEP = 60, REACH = 20, SINK = 0.5; // the drawn grid (m). Each point goes as low as the ground REACH metres around it, less SINK (m), so a slope never cuts through a street
const SEA = 0.6;                         // below this it is water (m)

/** read(path) -> ArrayBuffer. Resolves to { terrain, at(x, z), files }: true metres; files = path -> buffer, so that nobody fetches them again. */
export async function loadGround(read) {
  const names = [CITY, ...FINE], got = await Promise.all(names.map((n) => read(n))), [city, ...fine] = got.map(parseTerrain), terrain = fine.length ? patchwork(city, fine) : makeTerrain(city); terrain.city = city;
  return { terrain, at: (x, z) => { const y = terrain.at(x, z); return y === y ? y : 0; }, files: new Map(names.map((n, i) => [n, got[i]])) };
}

/** What is drawn of it: { geometry, step, ni, nj }, with the vertical stretch `ex` in the points. Point (i, j) is at x = i * step, z = -j * step. */
export function groundGeometry(THREE, { terrain, at }, ex) {
  const ni = Math.floor((terrain.nx - 1) * terrain.cell / STEP) + 1, nj = Math.floor((terrain.nz - 1) * terrain.cell / STEP) + 1, r = REACH;
  const pos = new Float32Array(ni * nj * 3), idx = new Uint32Array((ni - 1) * (nj - 1) * 6);
  for (let i = 0, k = 0; i < ni; i++) for (let j = 0; j < nj; j++, k += 3) {
    const x = i * STEP, z = -j * STEP, a = at(x, z);
    pos[k] = x; pos[k + 1] = ex * (a < SEA ? Math.min(a, 0) : Math.min(a, at(x - r, z), at(x + r, z), at(x, z - r), at(x, z + r)) - SINK); pos[k + 2] = z;
  }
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
