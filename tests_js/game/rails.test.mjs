/* Muni's rails (game/world/rails.js, game/render/rails.js): the file, whom a track belongs to, and that no rail sinks into the street. Made-up tracks on the shipped streets. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { GAUGE, beside, createRails, parseRails } from '../../site/v3/game/world/rails.js';
import { CODE, buildTracks } from '../../site/v3/game/render/rails.js';
import { VIEW_EX } from '../../site/v3/game/render/scale.js';

const base = new URL('../../site/v3/', import.meta.url), read = async (u) => { const b = readFileSync(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await loadWorld({ base, read }), g = data.graph;
const file = (l) => new Int32Array([0x4c524653, l.length, ...l.flatMap(([kind, p]) => { let x = 0, z = 0; return [p.length, kind, ...p.flatMap(([a, b]) => { const u = Math.round(a * 100), v = Math.round(b * 100), d = [u - x, v - z]; x = u; z = v; return d; })]; })]).buffer;
/// A stand-in for the mesh builder of render/roads.js.
const builder = () => { const pos = [], idx = [], A = []; return { pos, idx, A, vert(x, y, z, gx, gz, a) { pos.push(x, y, z); A.push(a); return A.length - 1; } }; };
/// Tracks along the middle of some streets.
const some = []; for (let e = 5; e < g.nEdges && some.length < 30; e += 401) if (!(g.edgeFlags[e] & 3) && g.edgeLen[e] > 50) { const p = []; for (let i = g.polyOff[e]; i < g.polyOff[e + 1]; i++) p.push([g.px[i], g.pz[i]]); some.push([e, some.length % 2, p]); }

test('the file comes back as written, and a broken one is refused', () => {
  const l = parseRails(file([[0, [[1.5, -2], [4, 6]]], [1, [[100, 0], [101, 1], [102.25, 5]]]])); assert.equal(l.length, 2); assert.deepEqual(l[0], { kind: 0, p: [[1.5, -2], [4, 6]] }); assert.deepEqual(l[1].p[2], [102.25, 5]);
  assert.throws(() => parseRails(new ArrayBuffer(16)), /bad/); assert.throws(() => parseRails(file([[0, [[0, 0], [1, 1]]]]).slice(0, -4)), /short/); assert.throws(() => parseRails(file([[7, [[0, 0], [1, 1]]]])), /kind/);
});

test('a line beside another keeps its distance, in a bend too', () => {
  const p = [[0, 0], [10, 0], [20, 5], [25, 15]], q = beside(p, 2); for (let i = 1; i < p.length; i++) { const dx = p[i][0] - p[i - 1][0], dz = p[i][1] - p[i - 1][1], l = Math.hypot(dx, dz); for (const r of [q[i - 1], q[i]]) assert.ok(Math.abs((dx * (r[1] - p[i - 1][1]) - dz * (r[0] - p[i - 1][0])) / l - 2) < 1e-6); }
});

test('every piece belongs to one street, and one far from all streets to none', () => {
  const w = createWorld(data), R = createRails(w, parseRails(file([...some.map(([, k, p]) => [k, p]), [0, [[-50000, 0], [-50010, 0]]]]))), all = R.of(0, g.nEdges), n = some.reduce((a, [, , p]) => a + p.length - 1, 0); assert.equal(all.length, n);
  const [t0, first, count] = [0, g.tiles[3][2], g.tiles[3][3]]; assert.ok(R.of(first, count).length <= n - t0);
});

test('rails lie on the street, never in it, and take few triangles', () => {
  const w = createWorld(data), tracks = parseRails(file(some.map(([, k, p]) => [k, p]))), R = createRails(w, tracks), M = builder(), U = {}; let length = 0; for (const t of tracks) for (let i = 1; i < t.p.length; i++) length += Math.hypot(t.p[i][0] - t.p[i - 1][0], t.p[i][1] - t.p[i - 1][1]) * (t.kind ? 3 : 2);
  buildTracks(M, R.of(0, g.nEdges), w, 0, g.nEdges, Array.from({ length: g.nNodes }, (_, n) => n)); assert.ok(M.idx.length > 0); let low = 0, n = 0;
  for (let k = 0; k < M.idx.length; k += 3) { const v = [0, 1, 2].map((q) => M.idx[k + q] * 3); assert.equal(M.A[M.idx[k]][2], CODE); const c = [0, 1, 2].map((o) => (M.pos[v[0] + o] + M.pos[v[1] + o] + M.pos[v[2] + o]) / 3); w.surface(c[0], c[2], 0, 0, U, c[1] / VIEW_EX); n++; if (c[1] / VIEW_EX < U.y - 0.002) low++; }
  assert.equal(low, 0, `${low} of ${n} pieces lie in the street`); assert.ok(n < length / 2, `${n} triangles for ${Math.round(length)} m of rail`);
});

test('two rails of a track are a gauge apart', () => {
  const w = createWorld(data), [, , p] = some[0], R = createRails(w, [{ kind: 1, p: p.slice(0, 2) }]), M = builder(); buildTracks(M, R.of(0, g.nEdges), w, 0, g.nEdges, []); const outer = M.A.map((a, i) => [a, i]).filter(([a]) => a[2] === CODE && a[3] === 0 && a[0] === 0 && a[1] === 0).map(([, i]) => i * 3); assert.equal(outer.length, 2);
  const d = Math.hypot(M.pos[outer[0]] - M.pos[outer[1]], M.pos[outer[0] + 2] - M.pos[outer[1] + 2]); assert.ok(Math.abs(d - GAUGE[1] - 2 * 0.063) < 1e-3, `${d}`);
});

test('how far a track is, and nothing beyond what was asked for', () => {
  const R = createRails(createWorld(data), [{ kind: 0, p: [[100, 100], [160, 100]] }]); assert.ok(Math.abs(R.dist(130, 103, 5) - 3) < 1e-9); assert.ok(Math.abs(R.dist(164, 103, 6) - 5) < 1e-9); assert.equal(R.dist(130, 106, 5), Infinity); assert.equal(R.dist(-5000, 0, 5), Infinity);
});

test('a track does not climb an edge in the ground, and stays under a bridge', () => {
  const w = createWorld(data), [, , p] = some[0], a = p[0], b = p[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), far = [a, [a[0] + (b[0] - a[0]) / L * 60, a[1] + (b[1] - a[1]) / L * 60]], along = (x, z) => ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / L;
  const made = (y) => { const v = { ...w, surface: (x, z, hx, hz, o = {}, hint) => Object.assign(o, { y: y(along(x, z), hint), lift: 0 }) }; return createRails(v, [{ kind: 0, p: far }]).of(0, g.nEdges); }, length = (l) => l.reduce((n, { t, i }) => n + Math.hypot(t.p[i + 1][0] - t.p[i][0], t.p[i + 1][1] - t.p[i][1]), 0);
  assert.ok(Math.abs(length(made(() => 5)) - 60) < 0.01); const cliff = length(made((s) => (s < 30 ? 5 : 15))); assert.ok(cliff > 40 && cliff < 56, `${cliff}`);
  const under = made((s, hint) => (s > 25 && s < 35 && !(Math.abs(5 - hint) < 5) ? 15 : 5)); assert.ok(Math.abs(length(under) - 60) < 0.01); assert.ok(under.every(({ t }) => t.y.every((y) => y === 5)));
});

test('a track ends at a house and goes on behind it', () => {
  const w = createWorld(data), [, , p] = some[0], [a, b] = p, L = Math.hypot(b[0] - a[0], b[1] - a[1]), end = [a[0] + (b[0] - a[0]) / L * 60, a[1] + (b[1] - a[1]) / L * 60], s = (x, z) => ((x - a[0]) * (b[0] - a[0]) + (z - a[1]) * (b[1] - a[1])) / L;
  const v = { ...w, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 5, lift: 0 }), roofAt: (x, z) => (s(x, z) > 20 && s(x, z) < 32 ? 12 : -Infinity) }, l = createRails(v, [{ kind: 0, p: [a, end] }]).of(0, g.nEdges), at = l.map(({ t, i }) => [s(...t.p[i]), s(...t.p[i + 1])]);
  assert.ok(at.every(([u, q]) => q <= 20.01 || u >= 31.99), `${at}`); assert.ok(at.some(([u]) => u < 5) && at.some(([, q]) => q > 59));
});
