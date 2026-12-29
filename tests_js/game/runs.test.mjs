/* Several drop-ins and ends on one road of a level (world/runs.js): cut out of the road that is built, with a car to take back at every end. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as W from '../../site/v3/game/world/index.js';
import { cutRuns, runsId, choices } from '../../site/v3/game/world/runs.js';
import { readyLevel } from '../../site/v3/game/world/level.js';
import { createActivities, activitiesAt } from '../../site/v3/game/world/activities.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';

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
