/* The runs of San Francisco have checkpoints like those of any level (game/data/runs.js, made by tools/tracks/stops.py): parked cars where cars can really stand, and the drive back up from
   them by streets a car may take. On the measured city, as the phone and the server make it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadCity } from '../../server/relay/world.mjs';
import { makeParts } from '../../server/relay/city.mjs';
import { DEFAULT } from '../../site/v3/city/cities.js';
import { ENDS } from '../../site/v3/game/data/ends.js'; // a bottom that a person moved may be where no cars can park: the level tool says so
import { RUNS } from '../../site/v3/game/data/runs.js';
import { createActivities, activitiesAt, pairs, quiet } from '../../site/v3/game/world/activities.js';
import { createWayfinder } from '../../site/v3/game/world/wayfind.js';
import { MEASURED } from '../../site/v3/game/world/parking.js';
import { choices } from '../../site/v3/game/world/runs.js';
import { createGame } from '../../site/v3/game/core/game.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { createLoopback } from '../../site/v3/game/net/loopback.js';
import { TICK_HZ } from '../../site/v3/game/core/const.js';
import { setUnits } from '../../site/v3/game/core/units.js';
setUnits('metric'); // the words expected here are in metres; units.test.mjs has both

const city = await loadCity({ city: DEFAULT.beta }), { world, data, F } = city, g = world.graph, routes = [...city.routes.values()], roads = routes.filter((r) => !r.of);
const session = makeSession({ seed: 3, epochMs: 0, worldId: data.worldId, weatherId: city.weatherId, density: 1 }), parts = () => makeParts(city, session, createLoopback());
const list = createActivities({ world, routes, traffic: parts().traffic }), dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

test('every run of the city is a road with a start, checkpoints and an end, and keeps the id its best scores are kept under', () => {
  assert.deepEqual(roads.map((r) => r.id), ['potrero', 'ggh-yellow', 'ggh-orange', 'ggh-green', 'ggh-red', 'ggh-purple']);
  for (const r of roads) { const c = choices(routes, r); assert.ok(c.starts.length > 1 && c.ends.length > 1, r.id); assert.ok(c.starts.every((q) => q.name && q.run.drop > 10), r.id); }
  const toml = readFileSync(new URL('../../site/v3/game/data/source/level.toml', import.meta.url), 'utf8'), ids = toml.split(/^(?=\[)/m).filter((t) => t.startsWith('[[checkpoint]]')).map((t) => /^id = "(.*)"$/m.exec(t)[1]); // not the [[route]] rows of roads that were moved
  assert.deepEqual([...new Set(RUNS.flatMap((r) => [r.from.id, r.to.id]))].filter((id) => id !== 'top' && id !== 'bottom').sort(), ids.sort(), 'run tools/tracks/stops.py sf after a change to level.toml');
});
test('at every end and checkpoint stands a row of cars at a real curb, near it, clear of the bus stops, the crossings and each other', () => {
  parts(); assert.ok(world.bays.length > 5); for (const r of routes) assert.ok(world.endZones.some((z) => z.runs.includes(r.id)), r.id);
  for (const z of world.endZones) {
    assert.ok(z.cars.length >= 3 && z.back < (z.runs.some((id) => ENDS.roads[id]?.edges) ? 600 : 130), `${z.route}: ${z.cars.length} cars, ${z.back} m from the end`);
    for (const c of z.cars) {
      assert.ok(g.edgeFlags[c.edge] & MEASURED); assert.ok(g.edgeFree[c.edge] < g.edgeHalfW[c.edge], 'others keep clear of them'); const s = world.surface(c.x, c.z, 0, 0, {}); assert.equal(s.edge, c.edge); assert.ok(s.node < 0, `${z.route}: on a crossing`);
      assert.ok(s.halfW - Math.abs(s.lat) < 2, 'at the curb'); assert.ok(world.bays.every((b) => dist(b, c) > 18), `${z.route}: at a bus stop`);
    }
    for (const c of z.cars) assert.equal(world.parking.on(c.edge).filter((q) => dist(q, c) < 4).length, c === z.cars[z.mine] ? 0 : 1, 'nobody else parks there, and yours is drawn by the page');
    assert.equal(world.meet(z.x, z.z, 0.3, {}).hits, 0);
  }
});
test('the cars offer the way to every start above them, the bus stop still offers the bus', () => {
  for (const z of world.endZones) { const here = activitiesAt(list, z.x, z.z); assert.ok(here.every((a) => a.kind === 'up')); assert.deepEqual(here.map((a) => a.level).sort(), [...z.runs].sort()); }
  for (const r of roads) assert.ok(activitiesAt(list, r.end.x, r.end.z).some((a) => a.kind === 'ride'), r.id);
  assert.equal(list.filter((a) => a.kind === 'ride').length, roads.length); const films = list.filter((a) => a.kind === 'film').length; assert.ok(films >= 1 && films <= roads.length, `${films} film cars`); // one at each top, and roads may share theirs
});
test('the way up for a car keeps to one-way streets and out of closed ones, once it has turned round', () => {
  const find = createWayfinder({ world, car: true });
  for (const r of routes) {
    const z = world.endZones.find((q) => q.runs.includes(r.id)); assert.ok(find.aim(r.start)); const way = find.from(z.x, z.z, 5000), s = {}; assert.ok(way.dist < r.length * 1.6 + 200, `${r.id}: ${way.dist} m`);
    let wrong = 0; for (const [x, , y, tx, tz] of way.points.slice(20)) { world.surface(x, y, tx, tz, s); if (s.node >= 0 || s.edge < 0) continue; const o = world.along(s.edge, s.s, 0, {}); if (!g.edgeLanesB[s.edge] && o.tx * tx + o.tz * tz < 0) wrong += 9; assert.ok(!(g.edgeFlags[s.edge] & 4), r.id); }
    assert.ok(wrong < 60, `${r.id}: ${wrong} m the wrong way`);
  }
});
for (const id of ['ggh-green', 'ggh-purple', 'ggh-yellow', 'potrero-top-kansas-mariposa']) test(`${id}: following the arrows from the car leads to the start`, () => {
  const route = city.routes.get(id), find = createWayfinder({ world, car: true }), game = createGame({ parts: parts(), mode: F.modes.find((m) => m.meta.id === 'drive_up'), route }), m = game.mode, b = m.body.s;
  const z = world.endZones.find((q) => q.runs.includes(id)); assert.ok(dist(b, z) < 14, `the drive begins ${dist(b, z)} m from the car`); find.aim(route.start); const first = find.from(b.x, b.z).points[2]; assert.ok(Math.cos(b.h) * (first[0] - b.x) + Math.sin(b.h) * (first[2] - b.z) > 0, 'it faces the first arrows'); let way = null, t = 0, goal = '', same = 0, most = 0;
  for (; !m.done && t < 400 * TICK_HZ; t++) {
    if (t % 12 === 0) way = find.from(b.x, b.z); const p = way.points.find((q, i) => i && Math.hypot(q[0] - b.x, q[2] - b.z) > 9) || way.head; let a = p ? Math.atan2(p[2] - b.z, p[0] - b.x) - b.h : 0; a = Math.atan2(Math.sin(a), Math.cos(a));
    game.step({ steer: Math.round(Math.max(-127, Math.min(127, a * 160))), thr: b.speed > (Math.abs(a) > 0.5 ? 4 : 9) ? -10 : 80, btn: 0 });
    if (m.status.goal === goal) most = Math.max(most, same += b.speed / TICK_HZ); else { goal = m.status.goal; same = 0; }
  }
  assert.ok(m.done, `still ${m.status.goal} after ${t / TICK_HZ} s`); assert.ok(dist(b, route.start) < 15, `it ends ${dist(b, route.start)} m from the start`); assert.ok(most < 500, `the way that is left said the same for ${most} m`); // up another street than the run it can't fall evenly
});
test('the cars of a checkpoint are one place with the start that is there, and only a checkpoint that a person made has a mark on the street', async () => {
  const marks = (acts, level) => { const both = pairs(acts), all = [...new Set(acts.map((a) => a.place))].map((id) => acts.filter((a) => a.place === id)); return all.filter((q) => !(both.has(q[0].place) && q[0].kind !== 'up') && !quiet(q, level)); };
  const both = pairs(list), starts = list.filter((a) => a.modeId === 'run' && a.route.of && a.route.from.id !== 'top'); assert.ok(starts.length > 5);
  for (const a of starts) assert.equal(both.get(a.place)?.up[0].kind, 'up', a.level); for (const r of roads) assert.ok(!both.has(list.find((a) => a.id === `run:${r.id}`).place), r.id);
  assert.ok(marks(list, false).every((q) => q[0].kind !== 'up' && !(q[0].kind === 'hill' && q.every((a) => a.route.of && a.route.from.id !== 'top'))), 'San Francisco keeps the marks it had');
  for (const [id, n] of [['tuna-canyon', 0], ['old-san-marcos', 0], ['montevina-road', 2], ['cowtown-024520', 1]]) {
    const L = await loadCity({ level: id }), acts = createActivities({ world: L.world, routes: [...L.routes.values()], level: true }), shown = marks(acts, true), mid = shown.filter((q) => q[0].kind === 'up' && q.every((a) => a.route.to && a.route.to.id !== 'bottom'));
    assert.equal(mid.length, n, id); assert.ok(shown.some((q) => q[0].kind === 'hill') && shown.some((q) => q[0].kind === 'up' && !mid.includes(q)), `${id}: top and bottom`);
  }
});
