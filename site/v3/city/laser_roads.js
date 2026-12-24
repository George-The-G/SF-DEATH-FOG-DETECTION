/* Beta only: freeways, ramps and footbridges as the laser measured them (spikes/pointcloud/decks.py), which the game's streets lack. Scenery: they are looked at and
   skated under, and nothing collides with them.
     const R = parseRoads(buffer);  const group = buildRoads(THREE, R, world);
   A ribbon is a line of stations [east, north, height, left edge, right edge, tilt * 10, where the deck really ends: 1 left, 2 right, 3 both], in metres. */
import { VIEW_EX } from '../game/render/scale.js';

const TILE = 1000, EVERY = 30, LANE = 3.6; // m: pieces of the picture; from column to column; width of a lane
const ROAD = 0x878da0, WALK = 0x8f8878, SIDE = 0x9a9488, UNDER = 0x5c5850, WHITE = 0xf0eee4, YELLOW = 0xe8bd48;

/// The unpacked file -> [{ foot, lanes, both, ground: it lies on the ground, s: stations }]
export function parseRoads(buffer) {
  const v = new Int32Array(buffer), list = []; if (v[0] !== 0x3152464c) throw new Error('laser freeways: not the right file');
  let o = 2; for (let k = 0; k < v[1]; k++) { const n = v[o++], what = v[o++], s = [], p = [0, 0, 0, 0, 0, 0, 0]; if (!(n > 1) || o + n * 7 > v.length) throw new Error('laser freeways: cut short'); for (let i = 0; i < n; i++) s.push(p.map((_, j) => (p[j] += v[o++]) / (j < 6 ? 10 : 1))); list.push({ foot: !!(what & 1), both: !!(what & 2), lanes: what >> 2 & 63, ground: !!(what & 256), s }); }
  if (o !== v.length) throw new Error('laser freeways: odd length'); return list;
}

/// Points along a ribbon: at(i)(o, up) -> [x, y, z] true metres, o metres to the left (-) or right (+) of its line, `up` above the road.
export const stations = (s) => s.map((v, i) => { const a = s[Math.max(0, i - 1)], b = s[Math.min(s.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d; return (o, up) => [v[0] + nx * o, v[2] + v[5] / 10 * o + up, -(v[1] + ny * o)]; });

/// Where the columns stand: [x, z, foot, top, half width]. Never on a street: such a column is moved along the ribbon's width, or left out.
/// A road on the ground in pieces of at most `step` metres: it follows its measured height, but the game's ground never comes through it. A street of the game that is already there wins (over).
export function lay({ s }, world, step = 8) {
  const at = stations(s), out = [], sf = {}, rows = [];
  for (let i = 0; i < s.length; i++) { const L = i ? Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]) : 0, n = i ? Math.max(1, Math.ceil(L / step)) : 1; for (let k = 1; k <= n; k++) { const f = k / n, w = (o) => (i ? at[i - 1](s[i - 1][o], 0).map((c, j) => c + (at[i](s[i][o], 0)[j] - c) * f) : at[0](s[0][o], 0)), a = w(3), b = w(4); rows.push([a, a.map((c, j) => (c + b[j]) / 2), b].map(([x, y, z]) => { world.surface(x, z, 0, 0, sf); return [x, Math.max(y, sf.y + .25), z, sf.y, sf.onRoad && Math.abs(sf.y - y) < 2]; })); } }
  for (let i = 1; i < rows.length; i++) for (const k of [0, 1]) { const q = [rows[i - 1][k], rows[i - 1][k + 1], rows[i][k], rows[i][k + 1]]; if (q.filter((p) => p[4]).length < 2) out.push({ q, k }); }
  return out;
}

export function columns({ foot, s, ground }, world) {
  if (ground) return [];
  const at = stations(s), out = [], sf = {}, T = foot ? .5 : 1.4; let run = 0;
  for (let i = 0; i < s.length - 1; i++) {
    const u = s[i], v = s[i + 1], L = Math.hypot(v[0] - u[0], v[1] - u[1]);
    for (let t = EVERY - run; t < L; t += EVERY) {
      const f = t / L, l = u[3] + (v[3] - u[3]) * f, r = u[4] + (v[4] - u[4]) * f, h = foot ? .4 : 1.1;
      for (const o of [(l + r) / 2, l + h, r - h]) { const p = at[i](o, -T + .1), q = at[i + 1](o, -T + .1), [x, y, z] = p.map((c, k) => c + (q[k] - c) * f); world.surface(x, z, 0, 0, sf); if (sf.onRoad) continue; if (y - sf.y > 3) out.push([x, z, sf.y - 1, y, h]); break; }
    }
    run = (run + L) % EVERY;
  }
  return out;
}

export function buildRoads(THREE, list, world) {
  const tiles = new Map(), tint = new Map(), rgb = (hex) => { let c = tint.get(hex); if (!c) tint.set(hex, c = new THREE.Color(hex).toArray()); return c; };
  let tile = null, flat = false; const into = (x, z) => { const k = `${Math.floor(x / TILE)},${Math.floor(z / TILE)},${flat}`; tile = tiles.get(k); if (!tile) tiles.set(k, tile = { p: [], c: [], flat }); };
  const quad = (a, b, d, e, hex) => { const k = rgb(hex); for (const v of [a, b, d, b, e, d]) { tile.p.push(v[0], v[1] * VIEW_EX, v[2]); tile.c.push(...k); } };
  for (const R of list) {
    const { foot, lanes, both, s, ground } = R, at = stations(s), T = foot ? .5 : 1.4, wall = foot ? 1.1 : .8; let lane = 0; flat = ground;
    const low = ([x, , z, g]) => [x, g - .6, z]; if (ground) for (const { q: [a, b, c, d], k } of lay(R, world)) { into(a[0], a[2]); quad(a, b, c, d, ROAD); if (k) quad(b, low(b), d, low(d), SIDE); else quad(a, low(a), c, low(c), SIDE); }
    for (let i = 0; i < s.length - 1; i++) {
      const [a, b, u, v] = [at[i], at[i + 1], s[i], s[i + 1]], [l, r, m, q] = [u[3], u[4], v[3], v[4]], L = Math.hypot(v[0] - u[0], v[1] - u[1]); into(u[0], -u[1]);
      if (ground) continue;
      quad(a(l, 0), a(r, 0), b(m, 0), b(q, 0), foot ? WALK : ROAD); quad(a(l, -T), b(m, -T), a(r, -T), b(q, -T), UNDER);
      for (const [x, y, k] of [[l, m, 1], [r, q, 2]]) { const w = u[6] & v[6] & k ? wall : 0; quad(a(x, -T), b(y, -T), a(x, w), b(y, w), SIDE); } // a low wall only where the deck really ends
      if (foot) continue;
      const N = lanes || Math.max(1, Math.round(Math.min(r - l, q - m) / 4.2)), mix = (o, f) => { const c = a(o, .06), d = b(o, .06); return c.map((w, k) => w + (d[k] - w) * f); };
      for (let k = 0; k <= N; k++) { // lanes run along the line of the map; what falls outside this ribbon belongs to its neighbour
        const o = (k - N / 2) * LANE, solid = k === 0 || k === N || (both && 2 * k === N); if (o < Math.max(l, m) + .3 || o > Math.min(r, q) - .3) continue;
        for (let t = solid ? 0 : (12 - lane % 12) % 12; t < L; t += solid ? L : 12) { const f = t / L, g = Math.min(1, (t + (solid ? L : 3.5)) / L); quad(mix(o - .09, f), mix(o + .09, f), mix(o - .09, g), mix(o + .09, g), both ? (2 * k === N ? YELLOW : WHITE) : k === N ? YELLOW : WHITE); }
      }
      lane += L;
    }
    for (const [x, z, y0, y1, h] of columns(R, world)) { into(x, z); const c = [[-h, -h], [h, -h], [h, h], [-h, h]]; for (let e = 0; e < 4; e++) { const [j, k] = c[e], [o, w] = c[(e + 1) % 4]; quad([x + j, y0, z + k], [x + o, y0, z + w], [x + j, y1, z + k], [x + o, y1, z + w], SIDE); } }
  }
  const group = new THREE.Group(), mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x070a12 }), over = mat.clone(); group.name = 'laser-freeways';
  Object.assign(over, { polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -40 }); // from high up the map draws its ground in larger steps, which would come through the road
  for (const { p, c, flat: f } of tiles.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(c.map((v) => Math.round(v * 255))), 3, true)); g.computeVertexNormals(); group.add(new THREE.Mesh(g, f ? over : mat)); }
  return group;
}
