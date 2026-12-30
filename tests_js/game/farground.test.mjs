/* The mesh a level's ground is drawn with far from the camera (render/farground.js): no cracks, close to the land, and what stands on it finds it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { farGround, OFF_ROAD } from '../../site/v3/game/render/farground.js';
import { loadWorld } from '../../site/v3/game/world/index.js';

const V3 = new URL('../../site/v3/', import.meta.url), cut = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
const levels = readdirSync(new URL('game/tracks/', V3)).filter((id) => existsSync(new URL(`game/tracks/${id}/meta.json`, V3)));
const load = (id) => loadWorld({ base: '', dataDir: `game/tracks/${id}/`, buildings: null, read: async (p) => cut(readFileSync(new URL(p, V3))) });

/// Area seen from above, and how many sides belong to one triangle only and don't lie on the edge of the land.
function whole(g, t) {
  const P = g.position, I = g.index, x1 = t.x0 + (t.nx - 1) * t.cell, z1 = t.z0 + (t.nz - 1) * t.cell, sides = new Map(); let area = 0, turned = 0;
  for (let k = 0; k < I.length; k += 3) {
    const [a, b, c] = I.subarray(k, k + 3), s = ((P[b * 3] - P[a * 3]) * (P[c * 3 + 2] - P[a * 3 + 2]) - (P[c * 3] - P[a * 3]) * (P[b * 3 + 2] - P[a * 3 + 2])) / 2; area += Math.abs(s); if (s >= 0) turned++;
    for (const [p, q] of [[a, b], [b, c], [c, a]]) { const key = Math.min(p, q) * 1e7 + Math.max(p, q); sides.set(key, (sides.get(key) || 0) + 1); }
  }
  let open = 0; for (const [key, n] of sides) if (n !== 2) { const p = Math.floor(key / 1e7), q = key % 1e7, on = (v, e, o) => Math.abs(P[p * 3 + o] - e) < 1e-2 && Math.abs(P[q * 3 + o] - e) < 1e-2; if (n > 2 || !(on(0, t.x0, 0) || on(0, x1, 0) || on(0, t.z0, 2) || on(0, z1, 2))) open++; }
  return { area: area / ((x1 - t.x0) * (z1 - t.z0)), open, turned };
}
const heightOf = (g) => { const o = new Float32Array(6); return (x, z) => { g.surface(x, z, o); return o[3] * g.position[o[0] * 3 + 1] + o[4] * g.position[o[1] * 3 + 1] + o[5] * g.position[o[2] * 3 + 1]; }; };

test('a grid of any size: one closed surface, facing up, that ends at the edge of the land', () => {
  const hill = (x, z) => 40 * Math.sin(x / 90) * Math.cos(z / 130);
  for (const [nx, nz, cell] of [[2, 2, 10], [33, 65, 10], [54, 38, 10], [101, 7, 20], [1300, 40, 10]]) {
    const t = { x0: -35, z0: 12, cell, nx, nz }, g = farGround(t, hill), w = whole(g, t); assert.ok(Math.abs(w.area - 1) < 1e-3, `${nx} x ${nz}: area ${w.area}`); assert.equal(w.open, 0); assert.equal(w.turned, 0);
    const at = heightOf(g); for (let k = 0; k < g.position.length; k += 3) { const y = at(g.position[k], g.position[k + 2]); assert.ok(Math.abs(y - g.position[k + 1]) < 0.02, `${nx} x ${nz}: ${y} at ${g.position.subarray(k, k + 3)}`); }
  }
});
for (const id of levels) test(`${id}: the far ground keeps the shape of the land and stays under the streets`, async () => {
  const { terrain: t, graph } = await load(id), g = farGround(t, t.at, { graph, off: 4 }), w = whole(g, t), at = heightOf(g); assert.ok(Math.abs(w.area - 1) < 1e-3); assert.equal(w.open, 0); assert.equal(w.turned, 0);
  assert.ok(g.index.length / 3 < 130000, `${g.index.length / 3} triangles`); // a phone draws this in every frame
  const all = [], road = []; for (let z = t.z0 + 3; z < t.z0 + (t.nz - 1) * t.cell; z += 37) for (let x = t.x0 + 3; x < t.x0 + (t.nx - 1) * t.cell; x += 37) all.push(Math.abs(at(x, z) - t.at(x, z)));
  for (let p = 0; p < graph.px.length; p++) road.push(at(graph.px[p], graph.pz[p]) - graph.py[p]);
  const q = (a, f) => a.sort((u, v) => u - v)[Math.floor((a.length - 1) * f)]; assert.ok(q(all, .5) < 2 && q(all, .99) < 8, `off by ${q(all, .5)} m, ${q(all, .99)}`); 
  assert.ok(q(road, .99) < OFF_ROAD + .1, `covers the street by ${q(road, .99)} m`);
});

test('bushes: what a square leaves out has shrunk to nothing, so nothing pops', async () => {
  const src = readFileSync(new URL('game/render/brush.js', V3), 'utf8'), { cardsAt, HOLD } = await import('../../site/v3/game/render/brush.js');
  // the shader's numbers: a card is there while its number is below n(d), and n only falls with distance; the square draws cardsAt(nearest corner), rounded up
  assert.match(src, /clamp\(n - aCard\.w, 0\., 1\.\)/); let last = Infinity; for (let d = 0; d < 900; d += .5) { const n = cardsAt(d); assert.ok(n <= last && last - n < 1 || last === Infinity); last = n; }
  assert.ok(HOLD.low < HOLD.med && HOLD.med < HOLD.high);
});

for (const id of levels.filter((l) => existsSync(new URL(`game/tracks/${l}/brush.bin`, V3)))) test(`${id}: no bush hangs over the ground`, async () => {
  const { readBrush, setDown } = await import('../../site/v3/game/render/brush.js'), { terrain: t } = await load(id), b = await readBrush(cut(readFileSync(new URL(`game/tracks/${id}/brush.bin`, V3))));
  const over = () => { let most = -Infinity; for (let i = 0; i < b.n; i++) most = Math.max(most, b.y[i] - t.at(b.x[i], b.z[i])); return most; };
  assert.ok(over() > 1, 'the survey and the ground differ here'); setDown(b, t.at); assert.ok(over() < 0.01, `${over()} m`);
});
