/* Several checkpoints on one road of a level (world/runs.js): cut out of the road that is built, with a car to take back at every end. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as W from '../../site/v3/game/world/index.js';
import { cutRuns, runsId, choices } from '../../site/v3/game/world/runs.js';
import { inEndZone } from '../../site/v3/game/world/endzone.js';
import { readyLevel } from '../../site/v3/game/world/level.js';
import { createActivities, activitiesAt } from '../../site/v3/game/world/activities.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { setUnits } from '../../site/v3/game/core/units.js';
setUnits('metric'); // the words expected here are in metres; units.test.mjs has both

const base = new URL('../../site/v3/', import.meta.url).href, dir = 'game/tracks/jamison-creek/', bytes = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const road = JSON.parse(readFileSync(new URL(`${dir}routes.json`, base), 'utf8')).routes[0], L = makeRoute(road).length;
const spot = (id, name) => ({ id, name }), TOP = spot('top', 'Summit'), LOW = spot('bottom', 'Highway'), MID = spot('mid', 'Turnout'), SOON = spot('soon', 'Bridge');
const run = (id, from, to, a, b) => ({ id, name: `${road.name}: ${from.name} to ${to.name}`, of: road.id, from, to, a, b, length: b - a, drop_m: 50 });
const runs = [run('top-soon', TOP, SOON, 0, L - 900), run('mid-low', MID, LOW, 800, L), run('mid-soon', MID, SOON, 800, L - 900)];
const read = async (u) => (u.endsWith(`${dir}routes.json`) ? new TextEncoder().encode(JSON.stringify({ routes: [road], runs })).buffer : bytes(u));
const data = await W.loadWorld({ base, dataDir: dir, buildings: `${dir}buildings.bin`, read }), plainId = JSON.parse(readFileSync(new URL(`${dir}roads.json`, base), 'utf8')).worldId;
const ids = data.routes.map((r) => r.id), loadedId = data.worldId, { world } = readyLevel(W, data), routes = data.routes.map(makeRoute), of = (id) => routes.find((r) => r.id === id);

test('the road comes first, then its runs, and they make another world', () => {
  assert.deepEqual(ids, [road.id, 'top-soon', 'mid-low', 'mid-soon']); assert.ok(loadedId.includes(runsId(runs))); assert.ok(plainId); assert.notEqual(runsId(runs), runsId(runs.slice(1))); assert.equal(data.run.id, road.id);
});
test('a run lies on its road, from its drop-in to its end', () => {
  for (const r of data.routes.slice(1)) {
    const q = of(r.id), full = of(road.id); assert.ok(Math.abs(q.length - (r.b - r.a)) < 1.5, `${r.id}: ${q.length}`);
    for (const [p, s] of [[q.start, r.a], [q.end, r.b]]) { const o = full.at(s, {}); assert.ok(Math.hypot(o.x - p.x, o.z - p.z) < 1.5, r.id); }
    let m = 0; r.edges.forEach(([e, d], k) => { const n = r.edges.length - 1, g = data.graph.edgeLen[e], a = k ? (d > 0 ? 0 : g) : r.s0, b = k < n ? (d > 0 ? g : 0) : r.s1; assert.ok(a >= -0.01 && a <= g + 0.01 && b >= -0.01 && b <= g + 0.01 && (b - a) * d > 0, r.id); m += Math.abs(b - a); });
    assert.ok(Math.abs(m - q.length) < q.length * 0.01 + 2, `${r.id}: ${m} m of street for ${q.length} m`);
  }
  assert.equal(cutRuns(data.graph, { routes: [road], runs })[0].of, road.id);
});
test('every end has its cars, shared by the runs that finish there', () => {
  assert.deepEqual(world.endZones.map((z) => z.runs), [[road.id, 'mid-low'], ['top-soon', 'mid-soon']]);
  for (const z of world.endZones) assert.ok(z.back > 0 && z.back < 600);
});
test('each run knows where its cars stand, for the drive back up', () => {
  for (const r of routes) {
    const z = world.endZones.find((q) => q.runs.includes(r.id)), p = r.at(r.length - z.back, {});
    assert.ok(Math.hypot(p.x - z.x, p.z - z.z) < 14, `${r.id}: ${Math.hypot(p.x - z.x, p.z - z.z)} m from the car`);
  }
});
test('each drop-in offers its own runs, each end the way to every top above it', () => {
  const list = createActivities({ world, routes, level: true }), at = (p) => [...new Set(activitiesAt(list, p.x, p.z).map((a) => a.level))];
  assert.deepEqual(at(of(road.id).start), [road.id, 'top-soon']); assert.deepEqual(at(of('mid-low').start), ['mid-low', 'mid-soon']);
  assert.deepEqual(at(world.endZones[1]), ['top-soon', 'mid-soon']);
});
test('choosing a drop-in keeps the end, and the other way round', () => {
  const c = choices(routes, of('mid-soon')); assert.deepEqual([c.from, c.to], ['mid', 'soon']);
  assert.deepEqual(c.starts.map((q) => [q.id, q.name, q.run.id]), [['top', 'Summit', 'top-soon'], ['mid', 'Turnout', 'mid-soon']]);
  assert.deepEqual(c.ends.map((q) => [q.id, q.name, q.run.id]), [['soon', 'Bridge', 'mid-soon'], ['bottom', 'Highway', 'mid-low']]);
  const some = choices(routes.filter((r) => r.id !== 'mid-soon'), of('top-soon')); assert.deepEqual(some.starts.map((q) => q.run.id), ['top-soon', 'mid-low']);
  assert.equal(choices([of(road.id)], of(road.id)).starts.length, 1);
});

test('checkpoints of a real level: parked cars at each, from which one drives up to every one above', async () => {
  const D = 'game/tracks/montevina-road/', d = await W.loadWorld({ base, dataDir: D, buildings: `${D}buildings.bin`, read: bytes }), { world: w } = readyLevel(W, d), all = d.routes.map(makeRoute), full = all[0], list = createActivities({ world: w, routes: all, level: true });
  const cat = JSON.parse(readFileSync(new URL('game/tracks/catalog.json', base), 'utf8')).tracks.find((t) => t.id === 'montevina-road'), stops = cat.routes[0].checkpoints; assert.ok(stops.length > 2);
  const c = choices(all, full); assert.deepEqual(c.starts.map((q) => q.id), stops.slice(0, -1).map((q) => q.id)); assert.deepEqual(c.ends.map((q) => q.id), stops.slice(1).map((q) => q.id)); assert.equal(w.endZones.length, stops.length - 1);
  c.ends.forEach((e, k) => {
    const z = w.endZones.find((q) => q.runs.includes(e.run.id)), up = activitiesAt(list, z.x, z.z); assert.ok(z.cars.length >= 3, e.name); assert.ok(up.every((a) => a.kind === 'up'), e.name);
    assert.deepEqual(new Set(up.map((a) => a.route.from?.id || 'top')), new Set(stops.slice(0, k + 1).map((q) => q.id)), e.name);
  });
  for (const s of c.starts) { const r = s.run, p = r.start; for (const q of w.endZones.flatMap((z) => z.cars)) assert.ok(Math.hypot(q.x - p.x, q.z - p.z) > 5, `${s.name} starts clear of the cars`); }
  const mid = w.endZones.find((z) => z.runs.includes(c.ends[0].run.id)); // who only passes a checkpoint's cars is still put back on the road there
  for (const q of mid.cars) { assert.ok(inEndZone(w.endZones, q.x, q.z, c.ends[0].run.id)); assert.ok(!inEndZone(w.endZones, q.x, q.z, full.id)); }
});
test('a drive up says where it goes', async () => {
  const { wayUp } = await import('../../site/v3/game/modes/drive_up.js');
  assert.equal(wayUp(of(road.id), 1500), '1.5 km to the top'); assert.equal(wayUp(of('mid-low'), 44), '40 m to Turnout'); assert.equal(wayUp(of('top-soon'), 44), '40 m to the top');
});
