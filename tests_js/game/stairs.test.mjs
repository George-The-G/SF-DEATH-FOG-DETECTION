/* Public stairways (game/world/stairs.js): the file, how one lies on the hill, and what a skater feels on it. Made-up stairways on the shipped hills. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { STEP_UP, createStairs, parseStairs } from '../../site/v3/game/world/stairs.js';
import { createWalks } from '../../site/v3/game/world/walks.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { BTN, STATE } from '../../site/v3/game/core/const.js';

const base = new URL('../../site/v3/', import.meta.url), read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await loadWorld({ base, read }), plain = createWorld(data), g = data.graph;
const file = (l) => new Int32Array([0x54534653, l.length, ...l.flatMap(([w, ...p]) => [p.length, w, ...p.flat().map((v) => Math.round(v * 10))])]).buffer;

/// Stairs for the test: 20 m straight up the hill beside streets, wherever that gives a stairway about as steep as real ones.
const tries = []; { const u = {}, P = {}; for (let e = 11; e < g.nEdges && tries.length < 4000; e += 7) { if (g.edgeFlags[e] & 3 || g.edgeLen[e] < 60) continue; for (const o of [-1, 1]) { plain.road.along(e, g.edgeLen[e] / 2, o * (g.edgeHalfW[e] + 5), P); plain.surface(P.x, P.z, 0, 0, u); const l = Math.hypot(u.nx, u.nz); if (l < 0.2) continue; tries.push([0, [P.x, P.z], [P.x - u.nx / l * 20, P.z - u.nz / l * 20]]); } } }
const world = createWorld(data); createWalks(world); const stairs = createStairs(world, parseStairs(file(tries))), made = tries.flatMap((_, k) => stairs.lay(k)), good = made.filter((f) => { const s = (f.hi - f.lo) / ((f.n - 1) * f.d); return s > 0.25 && s < 0.45 && f.noses.length > 20; });

test('the file comes back as written, and a broken one is refused', () => {
  const l = parseStairs(file([[30, [1.5, -2], [4, 6]], [0, [0, 0], [1, 1], [2, 5]]])); assert.equal(l.length, 2); assert.deepEqual(l[0], { half: 1.5, p: [[1.5, -2], [4, 6]] }); assert.equal(l[1].half, 1.2); assert.equal(l[1].p.length, 3);
  assert.throws(() => parseStairs(new ArrayBuffer(16)), /bad/); assert.throws(() => parseStairs(file([[0, [0, 0], [1, 1]]]).slice(0, -4)), /short/);
});

test('stairs only go up, one step for each step of height, and do not hang in the air', () => {
  assert.ok(good.length > 3, `${good.length} stairways`);
  for (const f of made) {
    for (let i = 1; i < f.n; i++) assert.ok(f.y[i] >= f.y[i - 1]); assert.ok(Math.abs(f.up - STEP_UP) < 0.05); assert.equal(f.noses.length, Math.round((f.hi - f.lo) / f.up));
    for (let i = 1; i < f.noses.length; i++) assert.ok(f.noses[i][0] >= f.noses[i - 1][0] && Math.abs(f.noses[i][1] - f.noses[i - 1][1] - f.up) < 1e-9); assert.ok(Math.abs(f.noses.at(-1)[1] - f.hi) < 1e-6);
  }
});

test('the ground follows the stairs without a jump, is the same whoever asks first, and beside them nothing changes', () => {
  const again = createWorld(data); createWalks(again); createStairs(again, parseStairs(file(tries))); const f = good[0], L = (f.n - 1) * f.d; let last = null, on = 0;
  for (let s = 0; s <= L; s += 0.05) { const q = Math.min(f.n - 2, Math.floor(s / f.d)), t = s / f.d - q, x = f.x[q] + t * (f.x[q + 1] - f.x[q]), z = f.z[q] + t * (f.z[q + 1] - f.z[q]), u = world.surface(x, z, 0, 0, {}); if (u.steps) on++; assert.equal(again.surface(x, z, 0, 0, {}).y, u.y); if (last !== null) assert.ok(Math.abs(u.y - last) < 0.09, `${s}`); last = u.y; }
  assert.ok(on > L / 0.05 * 0.6); const i = f.n >> 1, x = f.x[i] - f.tz[i] * 4, z = f.z[i] + f.tx[i] * 4, w = createWorld(data); createWalks(w); assert.equal(world.surface(x, z, 0, 0, {}).y, w.surface(x, z, 0, 0, {}).y);
});

/// dir -1: down from the top, 1: up from the foot.
function ride(f, dir, speed, ticks, input = () => 0) {
  const b = createBody(world, 'skater'), i = dir < 0 ? f.n - 3 : 1; b.place(f.x[i], f.z[i], Math.atan2(f.tz[i], f.tx[i]) + (dir < 0 ? Math.PI : 0), speed); let fell = false, most = 0, steps = 0;
  for (let t = 0; t < ticks; t++) { b.step({ steer: 0, thr: 0, btn: input(t) }, { emit() {} }); if (b.s.state === STATE.BAIL) fell = true; if (b.s.air < 0.02 && world.surface(b.s.x, b.s.z, 0, 0, {}, b.s.y).steps) { steps++; most = Math.max(most, b.s.speed); } } return { b, fell, most, steps };
}

test('rolling down stairs rattles him to a steady speed, up them he stops, and nobody falls', () => {
  for (const f of good.slice(0, 4)) {
    const down = ride(f, -1, 3, 200), up = ride(f, 1, 4, 90); assert.ok(down.steps > 30, `${down.steps}`); assert.ok(!down.fell && !up.fell); assert.ok(down.most < 7 && down.most > 2.5, `${down.most}`); assert.ok(up.b.s.speed < 0.6, `${up.b.s.speed}`);
  }
});

test('an ollie over steps costs nothing: in the air the stairs do not brake', () => {
  const f = good[0], roll = ride(f, -1, 5, 40), hop = ride(f, -1, 5, 40, (t) => (t < 6 ? BTN.JUMP : 0)); assert.ok(hop.steps < roll.steps && hop.b.s.speed > 4.9, `${hop.b.s.speed} ${roll.b.s.speed}`);
});

test('a line drawn up one side and down the other, as the map has the two flights at Quintara Street, becomes a flight each way', () => {
  const f = good[0], a = 0, b = f.n - 1, side = [-f.tz[a] * 6, f.tx[a] * 6], p = [[f.x[a], f.z[a]], [f.x[b], f.z[b]], [f.x[b] + side[0], f.z[b] + side[1]], [f.x[a] + side[0], f.z[a] + side[1]]], w = createWorld(data); createWalks(w); const l = createStairs(w, parseStairs(file([[0, ...p]]))).lay(0);
  assert.equal(l.length, 2); for (const o of l) assert.ok(o.hi - o.lo > (f.hi - f.lo) * 0.5 && o.noses.length > 10, `${o.hi - o.lo}`); const mid = l.map((o) => [o.x[o.n >> 1], o.z[o.n >> 1]]); assert.ok(Math.hypot(mid[0][0] - mid[1][0], mid[0][1] - mid[1][1]) > 3);
});
