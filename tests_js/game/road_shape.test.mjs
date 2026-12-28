/* The measured roads (tools/tracks/pavement.py), checked on the levels as shipped, with the numbers of the road playground (site/v3/play/road.js). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { loadStreets } from '../../site/v3/game/world/roads.js';
import { profile, sums, differences, moved } from '../../site/v3/play/road.js';
import { loadWorld, createWorld } from '../../site/v3/game/world/index.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createRoads } from '../../site/v3/game/render/roads.js';

const base = new URL('../../site/v3/', import.meta.url), read = async (u) => { const b = await readFile(new URL(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const road = async (id) => profile(await loadStreets({ base, dataDir: `game/tracks/${id}/`, read }));

test('HWY 35 runs downhill all the way, and every bend leans into the turn', async () => {
  const P = await road('hwy35-skyline-r4w'), s = sums(P);
  assert.equal(s.up, 0); assert.ok(s.steepest < 0, `steepest climb ${s.steepest}`);
  assert.ok(s.bends > 800, `${s.bends} m of bends found`); assert.equal(s.wrong, 0);
  assert.ok(P.every((p) => p.slope > -9 && Math.abs(p.bank) < 16)); // the laser survey: at most 7.5 % down, 15 % camber
});

test('Metcalf Road keeps the few flat bends it has and no steep wrong ones', async () => {
  const s = sums(await road('san-jose-r4w'));
  assert.ok(s.wrong < .15 * s.bends && s.worst > -6, JSON.stringify(s));
});

test('the playground names the places where two roads differ, and none for the same road', async () => {
  const P = await road('hwy35-skyline-r4w'), Q = P.map((p, i) => (i > 200 && i < 215 ? { ...p, slope: 5, bank: p.bank - 9 } : p));
  const d = differences(Q, P); assert.equal(d.length, 1); assert.ok(d[0].up && Math.abs(d[0].p.s - P[207].s) < 40); assert.equal(differences(P, P).length, 0);
  const from = { x0: 1000, y0: 5000 }, to = { x0: 600, y0: 4600 }, far = moved(P, from, to); // the same road with more land around it: another zero point
  assert.ok(Math.abs(far[9].x - P[9].x - 400) < 1e-6 && Math.abs(far[9].z - P[9].z + 400) < 1e-6); assert.equal(differences(P, moved(far, to, from)).length, 0);
});

/* Rebuilt from the laser survey on 2026-12-28. most: the share of the bends that may lean away by over 2 %, a little above what the survey itself shows (Tuna Canyon is built that way: 23 %). */
for (const [id, most, up] of [['mt-hamilton', .03, 1.5], ['jamison-creek', .05, 0], ['old-san-marcos', .03, 2.5], ['tuna-canyon', .28, .5]]) test(`${id}: slope and camber are those of the laser survey`, async () => {
  const P = await road(id), s = sums(P);
  assert.ok(s.bends > 2000, `${s.bends} m of bends found`); assert.ok(s.wrong <= most * s.bends, `${s.wrong} of ${s.bends} m lean away`);
  assert.ok(s.steepest <= up, `steepest climb ${s.steepest}`); assert.ok(P.some((p) => Math.abs(p.bank) > 7), 'the camber is not cut off at 5.5 % any more');
});

test('the ground stays under every run and every bridge, looked at each metre along and half metre across', async () => {
  for (const id of (await readdir(new URL('game/tracks/', base), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)) {
    const dir = `game/tracks/${id}/`, data = await loadWorld({ base, dataDir: dir, buildings: `${dir}buildings.bin`, district: 'all', read }), world = createWorld(data), g = data.graph, o = {}; let n = 0;
    const lines = data.routes.map((r) => ({ name: r.id, line: r.poly.map(([x, , z]) => [x, z]) }));
    for (let e = 0; e < g.nEdges; e++) if (g.edgeFlags[e] & 1) lines.push({ name: `bridge ${e}`, only: e, line: Array.from({ length: g.polyOff[e + 1] - g.polyOff[e] }, (_, i) => [g.px[g.polyOff[e] + i], g.pz[g.polyOff[e] + i]]) });
    for (const { name, only, line } of lines) for (let i = 1, s = 0; i < line.length; i++) {
      const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az, L = Math.hypot(dx, dz); if (L < .01) continue;
      for (let q = 0; q < L; q++) for (let c = -4; c <= 4; c += .5) { const x = ax + (dx * q - dz * c) / L, z = az + (dz * q + dx * c) / L; world.surface(x, z, dx / L, dz / L, o); if (!o.onRoad || (only !== undefined && o.edge !== only)) continue; n++;
        const up = data.terrain.at(x, z) - o.y; assert.ok(!(up > 0), `${id}, ${name} at ${Math.round(s + q)} m: the ground stands ${up.toFixed(2)} m above the road`); }
      s += L;
    }
    assert.ok(n > 10000, `${id}: only ${n} places looked at`);
  }
});

let THREE = null; for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }
test('the road and its curbs are drawn wherever a level is ridden, also on a phone and far from where a long street begins', { skip: !THREE && 'three is not installed (set THREE_PATH)' }, async () => {
  for (const id of (await readdir(new URL('game/tracks/', base), { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name)) {
    const dir = `game/tracks/${id}/`, data = await loadWorld({ base, dataDir: dir, buildings: `${dir}buildings.bin`, read }), world = createWorld(data), g = data.graph, o = {}, p = {};
    const roads = createRoads({ THREE, scene: new THREE.Scene(), graph: g, world, quality: 'low' });
    for (const run of data.routes.map(makeRoute)) for (let s = 0; s < run.length; s += 60) {
      run.at(s, p); world.surface(p.x, p.z, p.tx, p.tz, o); const t = g.tiles.findIndex(([, , first, n]) => o.edge >= first && o.edge < first + n);
      roads.update(p); roads.update(p); assert.ok(roads.drawn(t), `${run.id}: no road at ${s} m`);
    }
  }
});
