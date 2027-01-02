/* Bad pavement and dirt (world/pave.js, surface.json from tools/tracks/surface.py): the file, the ground they make, and that dirt is rumbly and harder to hold, but can be ridden. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as W from '../../site/v3/game/world/index.js';
import { readyLevel } from '../../site/v3/game/world/level.js';
import { createPave, BAD, DIRT, FEEL, GOOD, KINDS } from '../../site/v3/game/world/pave.js';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createBody as liveBody } from '../../site/v3/game/skater/player.js';
import { STATE } from '../../site/v3/game/core/const.js';
import { mapFiles } from '../../server/cloud/files.mjs';

const base = new URL('../../site/v3/', import.meta.url).href, here = (f) => new URL(`../../site/v3/game/tracks/${f}`, import.meta.url);
const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const laid = JSON.parse(readFileSync(here('catalog.json'), 'utf8')).tracks.map((t) => t.id).filter((id) => JSON.parse(readFileSync(here(`${id}/roads.json`), 'utf8')).surface);
const load = (id) => W.loadWorld({ base, dataDir: `game/tracks/${id}/`, buildings: null, read }); // as the online server loads it: without what is only for the eye

/// A straight road down a slope, all of one kind.
function road(kind, grade = 0.06) {
  const l = Math.hypot(1, grade), w = { graph: { edgeHalfW: [4] }, road: {}, minute: 0, real: true, nearestRoad: () => null, wetAt: () => 0, collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }),
    surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: -grade * x, nx: grade / l, ny: 1 / l, nz: 0, onRoad: true, paved: true, edge: 0, s: x + 1e4, lat: z, halfW: 4, tx: 1, tz: 0, grade: -grade, node: -1, wet: 0, lift: 0 }) };
  if (kind) createPave(w, { v: 1, streets: { 0: [[0, 1e6, KINDS[kind]]] } }); return w;
}
/// Six seconds with the thumb held at `steer`. -> how much the yaw shakes (deg/s from tick to tick), the least and most his wheels carry (N), what became of him.
function ride(kind, v, steer = 0, make = createBody) {
  const b = make(road(kind), 'skater'); b.place(0, 0, 0, v); let fell = false, was = 0, wasD = 0, shake = 0, least = 1e9, most = 0, side = 0;
  for (let t = 0; t < 360; t++) { b.step({ steer: t < 60 ? 0 : steer, thr: 0, btn: 0 }, { emit() {} }); if (b.s.state === STATE.BAIL) fell = true; if (!b.sim) continue; const q = b.sim.s, d = q.r - was; if (t > 60) { shake += (d - wasD) ** 2; const F = q.nFL + q.nFR + q.nRL + q.nRR; least = Math.min(least, F); most = Math.max(most, F); side = Math.max(side, Math.abs(q.latA)); } was = q.r; wasD = d; }
  return { fell, shake: Math.sqrt(shake / 300) * 57.3, least, most, side, v: b.s.speed };
}

test('Cowtown: good, bad, dirt and bad pavement again, where George says it is', async () => {
  assert.ok(laid.includes('cowtown-024520')); const d = await load('cowtown-024520'), w = W.createWorld(d); createPave(w, d.surface);
  /* metres down the road as it was built: its top may have been moved since (tools/tracks/ends.py), the places on its streets have not */
  const json = (f) => JSON.parse(readFileSync(here(`cowtown-024520/${f}`), 'utf8')), now = json('routes.json').routes[0], r = existsSync(here('cowtown-024520/source/built.json')) ? json('source/built.json').roads[now.id] : now, g = d.graph;
  const kind = (m) => {
    for (let k = 0; k < r.edges.length; k++) {
      const [e, dir] = r.edges[k], L = g.edgeLen[e], from = k ? (dir > 0 ? 0 : L) : r.s0, len = dir > 0 ? L - from : from; if (m > len) { m -= len; continue; }
      const s = from + dir * m; let p = g.polyOff[e]; while (p < g.polyOff[e + 1] - 1 && g.ps[p] < s) p++; return w.surface(g.px[p], g.pz[p], 1, 0, {}, g.py[p]).pave;
    }
  };
  for (const [m, k] of [[100, GOOD], [1700, GOOD], [1800, BAD], [1900, BAD], [1950, DIRT], [2500, DIRT], [3080, DIRT], [3150, BAD], [3700, BAD]]) assert.equal(kind(m), k, `${m} m`);
});
for (const id of laid) test(`${id}: its surfaces lie on its own streets, in order, and the server has the file`, async () => {
  const d = await load(id), g = d.graph; for (const [e, l] of Object.entries(d.surface.streets)) { assert.ok(+e < g.nEdges); l.forEach(([a, b, k], i) => { assert.ok(b > a && a >= 0 && b < g.edgeLen[e] + 1 && KINDS.indexOf(k) > 0); if (i) assert.ok(a >= l[i - 1][1]); }); }
  assert.ok((await mapFiles()).some((f) => f.endsWith(`${id}/surface.json`)));
});
test('a level without the file is untouched, one with it is another world for everyone online, and a wrong file is refused', async () => {
  const w = road(0), was = w.surface; assert.equal(createPave(w, null), ''); assert.equal(w.surface, was); assert.equal(w.pave, null);
  const F = { createWorld: W.createWorld }, d = await load('cowtown-024520'), e = { ...d, surface: null }; readyLevel(F, d); readyLevel(F, e); assert.match(d.worldId, /-pave[0-9a-f]+-hard1$/); assert.ok(d.worldId.startsWith(e.worldId.replace(/-hard1$/, '')) && !/pave/.test(e.worldId));
  assert.throws(() => createPave(road(0), { v: 2, streets: {} }), /version/); assert.throws(() => createPave(road(0), { v: 1, streets: { 0: [[0, 5, 'mud']] } }), /mud/); assert.throws(() => createPave(road(0), { v: 1, streets: { 0: [[5, 5, 'bad']] } }), /surface.json/);
});
test('bumps are small, their slope is that of their height, and one surface runs into the next without a step', () => {
  const w = road(DIRT, 0), o = {}, d = 1e-4; let top = 0; for (let i = 0; i < 4000; i++) { const x = i * 0.0713, z = Math.sin(i) * 3, h = i * 0.37, c = Math.cos(h), n = Math.sin(h), a = w.surface(x, z, c, n, {}), b = w.surface(x + c * d, z + n * d, c, n, o); top = Math.max(top, Math.abs(a.y)); assert.ok(Math.abs((b.y - a.y) / d - (a.shake + b.shake) / 2) < 0.006, `${i}`); }
  assert.ok(top > 0.006 && top <= FEEL[DIRT].high, `${top}`);
  const s = road(0, 0); createPave(s, { v: 1, streets: { 0: [[1e4 + 10, 1e4 + 20, 'bad'], [1e4 + 20, 1e4 + 40, 'dirt']] } }); let p = s.surface(0, 0, 1, 0, {}); const seen = new Set();
  for (let x = 0.01; x < 50; x += 0.01) { const q = s.surface(x, 0, 1, 0, {}); assert.ok(Math.abs(q.y - p.y) < 0.002 && Math.abs(q.grip - p.grip) < 0.01 && Math.abs(q.rough - p.rough) < 0.01, `${x}`); seen.add(q.pave); p = q; } assert.equal(seen.size, 3); assert.equal(p.grip, 1); assert.equal(p.rough, 0);
});
test('dirt is rumbly: the board shakes, more the faster he goes, bad pavement less; good pavement is as it was', () => {
  for (const v of [8, 14]) { const [g, b, d] = [GOOD, BAD, DIRT].map((k) => ride(k, v)); assert.ok(d.shake > 1.4 * b.shake && b.shake > 5 * g.shake, `${v}: ${g.shake} ${b.shake} ${d.shake}`); assert.ok(d.most - d.least > 1.5 * (b.most - b.least)); }
  assert.ok(ride(DIRT, 14).shake > 1.2 * ride(DIRT, 6).shake);
});
test('and harder to control: it holds less in a turn and takes speed, yet nobody falls from rolling over it', () => {
  const g = ride(GOOD, 14, 60), d = ride(DIRT, 14, 60); assert.ok(d.v < g.v, `${d.v} ${g.v}`); // a half lean, which both roads hold. At full lean (110) he turns less on dirt and so scrubs off less: since the race board's wheels read the gear bench (2026-12-29) he ends that one faster on dirt, 6.6 against 6.4 m/s; the old wheels did the same from 120
  const G = ride(GOOD, 14, 110), D = ride(DIRT, 14, 110); assert.ok(D.side < 0.8 * G.side, `holds less: ${D.side} of ${G.side} sideways`);
  for (const k of [BAD, DIRT]) for (const v of [3, 6, 10, 15, 20]) { const r = ride(k, v), p = ride(GOOD, v); assert.ok(!r.fell, `${KINDS[k]} ${v}`); assert.ok(r.v < p.v && r.v > 0.7 * p.v, `${KINDS[k]} ${v}: ${r.v} of ${p.v}`); assert.ok(r.least > 300 && r.most < 1600, `${r.least} ${r.most}`); }
  for (const v of [6, 14]) { const a = ride(DIRT, v, 0, liveBody), b = ride(GOOD, v, 0, liveBody); assert.ok(!a.fell && a.v < b.v, `the live skater ${v}`); }
});
