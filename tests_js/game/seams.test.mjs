// Streets are joined without bare ground: between twin roadways, round junctions and where a street gets wider (game/render/roads.js), in the city and on the levels alike.
// Looks at the drawn meshes from above. Needs three (THREE_PATH), as road_shape.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { loadLaserGround } from '../../site/v3/city/laser.js';
import { DEFAULT } from '../../site/v3/city/cities.js';
import { createRoads } from '../../site/v3/game/render/roads.js';

const site = new URL('../../site/v3/', import.meta.url), CELL = 0.25;
const read = async (u) => { const b = readFileSync(new URL(u, site)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
let THREE = null; for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }
const skip = !THREE && 'three is not installed (set THREE_PATH)', none = { at: () => [0, 0, 0], atNode: () => [0, 0, 0], uniforms: {}, setFrame() {}, setFile() {} };

/// Square metres that count as street, or lie less than 3 m wide between two streets, with no mesh over them. spots: [x, z, size].
function bare(world, graph, far, dressing, spots) {
  const roads = createRoads({ THREE, scene: new THREE.Scene(), graph, world, quality: 'low', far, map: far && { uniforms: { uMap: { value: 0 } } }, dressing });
  const out = spots.map(([cx, cz, size]) => {
    roads.update({ x: cx, z: cz }); const N = Math.round(size / CELL), on = new Uint8Array(N * N), ux = (v) => (v - cx + size / 2) / CELL, uz = (v) => (v - cz + size / 2) / CELL;
    for (const m of roads.group.children) { const P = m.geometry.attributes.position.array, I = m.geometry.index.array;
      for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], ax = ux(P[a]), az = uz(P[a + 2]), bx = ux(P[b]), bz = uz(P[b + 2]), qx = ux(P[c]), qz = uz(P[c + 2]), D = (bx - ax) * (qz - az) - (bz - az) * (qx - ax);
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, qx) - 0.5)), x1 = Math.min(N - 1, Math.floor(Math.max(ax, bx, qx) - 0.5)), z0 = Math.max(0, Math.ceil(Math.min(az, bz, qz) - 0.5)), z1 = Math.min(N - 1, Math.floor(Math.max(az, bz, qz) - 0.5)); if (D > -1e-9 || x0 > x1 || z0 > z1) continue; // seen from above only
        for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) { const px = i + 0.5, pz = j + 0.5, u = ((px - ax) * (qz - az) - (pz - az) * (qx - ax)) / D, v = ((bx - ax) * (pz - az) - (bz - az) * (px - ax)) / D; if (u > -1e-6 && v > -1e-6 && u + v < 1 + 1e-6) on[j * N + i] = 1; } } }
    let n = 0; const hit = (i, j, dx, dz) => { for (let r = 0.25; r <= 1.5; r += 0.25) { const a = Math.floor(i + 0.5 + dx * r / CELL), b = Math.floor(j + 0.5 + dz * r / CELL); if (a < 0 || b < 0 || a >= N || b >= N) return false; if (on[b * N + a]) return true; } return false; };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { if (on[j * N + i]) continue; if (world.road.at(cx - size / 2 + (i + 0.5) * CELL, cz - size / 2 + (j + 0.5) * CELL, 0, 0).onRoad) { n++; continue; } for (let k = 0; k < 8; k++) { const dx = Math.cos(k * Math.PI / 8), dz = Math.sin(k * Math.PI / 8); if (hit(i, j, dx, dz) && hit(i, j, -dx, -dz)) { n++; break; } } }
    return Math.round(n * CELL * CELL);
  }); roads.dispose(); return out;
}

test('the city has no strips of ground between and beside its streets', { skip }, async () => {
  const land = await loadLaserGround(read, DEFAULT.live), d = await loadWorld({ base: 'seams|', read: async (u) => { const p = u.split('|')[1]; return land.get(p) || read(p); } });
  const m = bare(createWorld(d), d.graph, { weather: none, setTile() {}, mode: 0 }, {}, [[6960, -6560, 90], [6640, -7220, 90], [6715, -7160, 70], [7284, -6922, 60], [6200, -7600, 60]]); // a median, a median that gets narrow, two forks, a wider street, five arms
  assert.ok(m.every((v) => v <= 20), `bare m2: ${m}`); // 67, 81, 53, 12, 10 before; what is left are the sharp outer corners of sidewalks
});

test('nor has the two-lane-and-two-lane part of HWY 35', { skip }, async () => {
  const d = await loadWorld({ base: site.href, dataDir: 'game/tracks/hwy35-skyline-r4w/', buildings: null, read }), m = bare(createWorld(d), d.graph, null, { sidewalks: false, guardrails: true }, [[1396, -3414, 60], [1375, -2986, 60]]);
  assert.ok(m.every((v) => v <= 3), `bare m2: ${m}`);
});

test('streets that grow a little in every picture are the same as those made at once, and are there before they are shown, also on a slow phone', { skip }, async () => {
  const land = await loadLaserGround(read, DEFAULT.live), d = await loadWorld({ base: 'grow|', read: async (u) => { const p = u.split('|')[1]; return land.get(p) || read(p); } }), world = createWorld(d), g = d.graph;
  const make = () => createRoads({ THREE, scene: new THREE.Scene(), graph: g, world, quality: 'low', far: { weather: none, setTile() {}, mode: 0 }, map: { uniforms: { uMap: { value: 0 } } } }), WALK = 350, from = { x: 5600, z: -6600 }, to = { x: 7600, z: -6600 };
  const byPlace = (roads) => new Map(roads.group.children.map((m) => { const p = m.geometry.attributes.position.array; return [`${p.length} ${p[0]} ${p[1]} ${p[2]} ${m.geometry.index.count}`, m.geometry]; })), now = performance.now;
  for (const slower of [1, 4]) {
    const roads = make(); let late = 0, seen = 0, longest = 0; roads.update(from); performance.now = () => now.call(performance) * slower;
    try { for (let x = from.x; x <= to.x; x += 0.5) { // 30 m/s at 60 pictures a second
      const t = now.call(performance); roads.update({ x, z: from.z }); longest = Math.max(longest, now.call(performance) - t);
      g.tiles.forEach(([tx, tz], i) => { const off = Math.hypot(Math.max(0, Math.abs(x - (tx + 0.5) * 500) - 250), Math.max(0, Math.abs(from.z - (tz + 0.5) * 500) - 250)); if (off < WALK) { seen++; if (!roads.drawn(i)) late++; } });
    } } finally { performance.now = now; }
    assert.ok(seen > 1000); assert.equal(late, 0, `${late} times a tile was not there in time, ${slower} times slower`);
    const once = make(); once.update(to); const A = byPlace(roads), B = byPlace(once); let same = 0;
    for (const [k, q] of B) { const p = A.get(k); assert.ok(p, `a piece made at once is missing or different: ${k}`); for (const n of Object.keys(q.attributes)) assert.deepEqual(p.attributes[n].array, q.attributes[n].array, n); assert.deepEqual(p.index.array, q.index.array); same++; }
    assert.ok(same > 10); console.log(`# ${slower} times slower: ${same} pieces the same, longest call ${longest.toFixed(1)} ms`); roads.dispose(); once.dispose();
  }
});

test('nor does a phone too slow to build them in time show streets or sidewalks later than one a picture; after a jump all are there at once, on the way down from the map one a picture', { skip }, async () => {
  const land = await loadLaserGround(read, DEFAULT.live), d = await loadWorld({ base: 'grow|', read: async (u) => { const p = u.split('|')[1]; return land.get(p) || read(p); } }), world = createWorld(d), g = d.graph, on = new Set(), ROAD = 2200, WALK = 700, now = performance.now;
  const roads = createRoads({ THREE, scene: new THREE.Scene(), graph: g, world, quality: 'med', far: { weather: none, setTile(t, v) { if (v) on.add(t); else on.delete(t); }, mode: 0 }, map: { uniforms: { uMap: { value: 0 } } } });
  const missing = (x, z) => { let n = 0; g.tiles.forEach(([tx, tz], i) => { const off = Math.hypot(Math.max(0, Math.abs(x - (tx + 0.5) * 500) - 250), Math.max(0, Math.abs(z - (tz + 0.5) * 500) - 250)); if (off < ROAD && !on.has(i)) n++; if (off < WALK && !roads.drawn(i)) n++; }); return n; };
  let t = 0; performance.now = () => (t += 1); // every street takes a millisecond: the same on every computer
  try {
    roads.update({ x: 5600, z: -6600 }); assert.equal(missing(5600, -6600), 0, 'the first view is whole');
    let since = 0, worst = 0; for (let x = 5600; x <= 7600; x += 1) { roads.update({ x, z: -6600 }); since = missing(x, -6600) ? since + 1 : 0; worst = Math.max(worst, since); } // 30 m/s at 30 pictures a second
    assert.ok(worst <= 8, `something was missing for ${worst} pictures in a row`);
    roads.update({ x: 5000, z: -3000 }); assert.equal(missing(5000, -3000), 0, 'a jump is whole');
    roads.update({ x: 9000, z: -3000 }, 0, true); let left = missing(9000, -3000); assert.ok(left > 5); while (left) { roads.update({ x: 9000, z: -3000 }, 0, true); const m = missing(9000, -3000); assert.ok(m < left, 'one a picture from the map'); left = m; }
    const before = roads.group.children.length; roads.update({ x: 9000, z: -3000 }, 0, true); assert.equal(roads.group.children.length, before, 'nothing is built ahead from the map');
  } finally { performance.now = now; roads.dispose(); }
});
