/* The laser city with the streets' real widths (city/sets.js, docs/journal/city/widths.md), and the cars that park on its roads: node --test tests_js/game/widths.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { SETS } from '../../site/v3/city/sets.js';
import * as own from '../../site/v3/city/laser_files.js';
import { loadLaser, loadLaserGround } from '../../site/v3/city/laser.js';
import { parsePoles } from '../../site/v3/city/poles.js';
import { createWorld, loadWorld } from '../../site/v3/game/world/index.js';
import { createParking, freeHalf, kerbs, MEASURED } from '../../site/v3/game/world/parking.js';
import { layGates } from '../../site/v3/game/modes/gates.js';
import { createActivities } from '../../site/v3/game/world/activities.js';
import { lanesOn } from '../../site/v3/game/traffic/network.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';

const site = new URL('../../site/v3/', import.meta.url), cut = (b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.length), read = async (p) => cut(readFileSync(new URL(p, site))), S = SETS.widths;
async function city(name) {
  const land = await loadLaserGround(read, name), L = await loadLaser(read, name), d = await loadWorld({ base: `${name}|`, read: async (u) => { const p = u.split('|')[1]; return land.get(p) || read(p); } });
  d.walls = L.walls(); d.graph = Object.assign(Object.create(Object.getPrototypeOf(d.graph)), d.graph, { passages: L.passages }); const world = createWorld(d), K = createParking(world, d.routes); return { d, world, g: world.graph, K };
}
const was = await city(''), now = await city('widths'), g = now.g, measured = [...Array(g.nEdges).keys()].filter((e) => g.edgeFlags[e] & MEASURED && !(g.edgeFlags[e] & 3)), sf = {}, near = {};
/* the same street in the city without measured widths: streets are numbered by where they lie, and junctions have moved a little */
const mid = (c, e) => c.world.road.along(e, c.g.edgeLen[e] / 2, 0, {}), byName = new Map(); for (let e = 0; e < was.g.nEdges; e++) { const k = was.g.streets[was.g.edgeStreet[e]], p = mid(was, e); if (!byName.has(k)) byName.set(k, []); byName.get(k).push([e, p.x, p.z, p.y]); }
const twin = Array.from({ length: g.nEdges }, (_, e) => { const p = mid(now, e); let best = -1, bd = 1e9; for (const [o, x, z, y] of byName.get(g.streets[g.edgeStreet[e]])) { const d = Math.hypot(x - p.x, z - p.z, y - p.y) + Math.abs(was.g.edgeLen[o] - g.edgeLen[e]); if (d < bd) { bd = d; best = o; } } return best; });

test('its files are what their names say; everything but houses over the road, streets, poles and standing trees is the laser city\'s own', () => {
  for (const k of ['TREES', 'ROADS', 'WIRES']) assert.equal(S[k], own[k], 'the laser city is new: make this one again (spikes/pointcloud/widths.mjs, then variant.mjs --ship widths)');
  for (const [k, size] of [['FILE', 'BYTES'], ['GROUND', 'GROUND_BYTES'], ['POLES', 'POLES_BYTES'], ['STAND', 'STAND_BYTES']]) { const raw = gunzipSync(readFileSync(new URL(S[k], site))); assert.equal(raw.length, S[size]); assert.ok(S[k].includes(createHash('sha1').update(raw).digest('hex').slice(0, 10))); }
  assert.ok(parsePoles(cut(gunzipSync(readFileSync(new URL(S.POLES, site))))).poles.length > 1000);
});

test('only streets with a measured width differ, and most of those are wider', () => {
  let wider = 0; assert.equal(was.g.nEdges, g.nEdges); assert.ok(new Set(twin).size > g.nEdges - 10); assert.ok(measured.length > 13000); assert.ok(!was.g.edgeFlags.some((f) => f & MEASURED));
  for (let e = 0; e < g.nEdges; e++) { const d = g.edgeHalfW[e] - was.g.edgeHalfW[twin[e]]; if (!(g.edgeFlags[e] & MEASURED)) assert.ok(Math.abs(d) < 0.011, `street ${e}`); else if (d > 0.5) wider++; } assert.ok(wider > measured.length * 0.5, `${wider}`);
});

test('cars on measured streets stand on the road along the kerb, never on the sidewalk, a crossing or another street', () => {
  let road = 0, drive = 0, along = 0; for (const e of measured) { const k = kerbs(g, e, false); for (const c of now.K.on(e)) {
    world: { now.world.surface(c.x, c.z, 0, 0, sf, c.y); if (sf.onRoad) { assert.equal(sf.edge, e); assert.equal(sf.node, -1); road++; const gap = sf.halfW - Math.abs(sf.lat); assert.ok(gap > 1 && gap < 1.4, `${gap}`); assert.ok(k.l || k.r); break world; } const p = {}; let d = 1e9, t = 0; for (let s = 0; s <= g.edgeLen[e]; s += 2) { now.world.road.along(e, s, 0, p); const q = (p.x - c.x) ** 2 + (p.z - c.z) ** 2; if (q < d) { d = q; t = Math.abs(Math.cos(c.h) * p.tx + Math.sin(c.h) * p.tz); } } if (t > 0.8) along++; drive++; }
  } } assert.ok(road > 25000 && drive > 1000, `${road} ${drive}`); assert.ok(along < 5, `${along} along the street on the sidewalk`); // a driveway where a street bends sharply
});

test('they leave the traffic its lanes and a clear way: 9.7 m or more beside them, 11 m on a run and between two rows', () => {
  const runs = new Set(now.d.routes.flatMap((r) => r.edges.map(([e]) => e))); let both = 0, one = 0;
  for (const e of measured) {
    const k = kerbs(g, e, runs.has(e)), n = k.l + k.r, w = 2 * g.edgeHalfW[e], L = lanesOn(w, g.edgeLanesF[e], g.edgeLanesB[e], true); if (!n) { assert.equal(g.edgeFree[e], g.edgeHalfW[e]); continue; } if (n === 2) both++; else one++;
    assert.ok(w - 2.4 * n >= (n === 2 || runs.has(e) ? 11 : 9.7) - 1e-3); assert.ok(g.edgeFree[e] >= (L.f + L.b - 1) * L.w / 2 + 1.45 - 1e-3); assert.ok(!(runs.has(e) && n === 2));
    for (const c of now.K.on(e)) { now.world.surface(c.x, c.z, 0, 0, sf, c.y); if (sf.onRoad) assert.ok(Math.abs(sf.lat) - c.halfW - 0.06 > g.edgeFree[e] - 0.12, 'a car reaches into the free way'); }
  } assert.ok(both > 50 && one > 100, `${both} ${one}`);
});

test('no street of a run is narrower than before, cars and all, and its gates and starts are free', () => {
  const free = ({ g, K, world }, e) => { let least = 2 * g.edgeHalfW[e]; const p = {}; for (let s = g.nodeR[g.edgeA[e]] + 6; s < g.edgeLen[e] - g.nodeR[g.edgeB[e]] - 6; s += 1) { let w = 0; for (const side of [-1, 1]) for (let l = 0; l < g.edgeHalfW[e]; l += 0.1) { world.road.along(e, s, side * l, p); K.closest(p.x, p.z, 0.02, p.y, near); if (near.car && near.gap < 0) break; w += 0.1; } least = Math.min(least, w); } return least; };
  for (const r of now.d.routes) {
    for (const [e] of r.edges) assert.ok(free(now, e) > free(was, twin[e]) - 0.15, `${r.id}, street ${e}: ${free(now, e)} m, was ${free(was, twin[e])}`);
    const R = makeRoute(r), G = layGates(R, now.world); assert.ok(G.n > 3); for (let i = 0; i < G.n; i++) for (const s of [-2, -1, 0, 1, 2]) { const x = G.x[i] - Math.sin(G.h[i]) * s, z = G.z[i] + Math.cos(G.h[i]) * s; now.K.closest(x, z, 0.3, now.world.surface(x, z, 0, 0, sf).y, near); assert.ok(!near.car || near.gap >= 0, `gate ${i} of ${r.id}`); }
    for (const a of createActivities({ world: now.world, routes: [R] })) { now.K.closest(a.x, a.z, 1, a.y, near); assert.ok(!near.car || near.gap >= 0, a.id); }
  }
});

test('no more walls stand in the streets than before, and what overhangs a street ends at its kerb', () => {
  const blocked = ({ g, world }) => { let n = 0; const p = {}, h = {}; for (let e = 0; e < g.nEdges; e++) { if (g.edgeFlags[e] & 3) continue; at: for (let s = g.nodeR[g.edgeA[e]]; s < g.edgeLen[e] - g.nodeR[g.edgeB[e]]; s += 2) for (const l of [-3, -2, -1, 0, 1, 2, 3]) { if (Math.abs(l) >= g.edgeHalfW[e]) continue; world.road.along(e, s, l, p); if (world.collide(p.x, p.z, 0.35, h).hits) { n++; break at; } } } return n; };
  const a = blocked(was), b = blocked(now); assert.ok(b < a * 0.6, `${b} streets with a wall within 3 m of the middle, before ${a}`);
});

test('no more steps lie across the paving than before, and only houses that stand mostly on a street can be passed', () => {
  const steps = ({ g, world }) => { let n = 0; const p = {}; for (let e = 0; e < g.nEdges; e++) { if (g.edgeFlags[e] & 3) continue; for (let s = 0; s <= g.edgeLen[e]; s += 4) { let y = null; for (let l = -g.edgeHalfW[e]; l <= g.edgeHalfW[e]; l += 0.5) { world.road.along(e, s, l, p); world.surface(p.x, p.z, 0, 0, sf); if (!sf.onRoad || g.edgeFlags[sf.edge] & 3) { y = null; continue; } if (y !== null && Math.abs(sf.y - y) > 0.6) { n++; break; } y = sf.y; } } } return n; };
  const a = steps(was), b = steps(now); assert.ok(b <= a, `${b} steps, before ${a}`); assert.ok(now.d.graph.passages.length < was.d.graph.passages.length + 20, `${now.d.graph.passages.length} parts to pass through`);
});

test('elsewhere, and in the city without measured widths, they stand past the edge of the road as before', () => {
  let n = 0; for (let e = 0; e < g.nEdges; e += 7) { assert.equal(kerbs(was.g, e), null); assert.equal(was.g.edgeFree[e], was.g.edgeHalfW[e]); if (g.edgeFlags[e] & MEASURED) continue; assert.equal(g.edgeFree[e], g.edgeHalfW[e]); for (const c of now.K.on(e)) { now.world.surface(c.x, c.z, 0, 0, sf, c.y); assert.ok(!sf.onRoad || Math.abs(sf.y - c.y) > 2); n++; } } assert.ok(n > 3000, `${n}`);
  assert.equal(freeHalf({}, { halfW: 5, edge: 3 }), 5); assert.equal(freeHalf({ graph: g }, { edge: -1 }), 4);
});
