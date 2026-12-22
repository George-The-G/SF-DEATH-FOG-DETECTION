/* The open world: places to join, roaming, the bus back up, one city from game to game, and the skater kept on the device. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as W from '../../site/v3/game/world/index.js';
import * as roam from '../../site/v3/game/modes/roam.js';
import { loadParts } from '../../site/v3/game/wire.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';
import { createCitySession } from '../../site/v3/game/net/city.js';
import { createActivities, activitiesAt } from '../../site/v3/game/world/activities.js';
import { createWayfinder, busesOf } from '../../site/v3/game/world/wayfind.js';
import { createMe, JACKETS } from '../../site/v3/game/open/me.js';
import { EV } from '../../site/v3/game/core/const.js';

const read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const F = await loadParts(), data = await W.loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, read }), world = W.createWorld(data), routes = data.routes.map(makeRoute);
const city = (seed = 3) => createCitySession({ F, data, world, seed, density: 1 }), push = { steer: 0, thr: 127, btn: 0 }, still = { steer: 0, thr: 0, btn: 0 };
const spot = (r) => roam.spotRoute(r.start.x, r.start.z, r.start.h), mode = (id) => F.modes.find((m) => m.meta.id === id);
const run = (g, n, input = still) => { for (let i = 0; i < n; i++) g.step(input); };

test('every run has its activities, and everything played starts at the top', () => {
  const list = createActivities({ world, routes, traffic: city().parts.traffic });
  assert.equal(new Set(list.map((a) => a.id)).size, list.length);
  for (const r of routes) {
    const of = list.filter((a) => a.level === r.id); for (const m of ['run', 'race', 'group']) assert.ok(of.some((a) => a.modeId === m), `${r.id} ${m}`);
    assert.ok(of.some((a) => a.kind === 'ride' && a.line >= 0), `${r.id} has a bus`);
    const at = activitiesAt(list, r.start.x, r.start.z); assert.ok(at.some((a) => a.modeId === 'run' && a.level === r.id), `${r.id}: landing at the top offers its hill run`);
    const end = activitiesAt(list, r.end.x, r.end.z); assert.ok(end.some((a) => a.kind === 'ride' && a.level === r.id), `${r.id}: the end of the run offers the bus up`);
  }
  for (const a of list) { assert.ok([a.x, a.y, a.z, a.h].every(Number.isFinite), a.id); if (a.modeId) assert.ok(mode(a.modeId), a.id); assert.ok(world.surface(a.route.start.x, a.route.start.z, 0, 0, {}).y > world.surface(a.route.end.x, a.route.end.z, 0, 0, {}).y, a.id); }
  for (const m of ['film', 'car', 'bus_line', 'bus_crazy']) assert.ok(list.some((a) => a.modeId === m), m);
  assert.deepEqual(activitiesAt(list, 0, 0), []);
});

test('the bus takes you from the bottom to the start of its run', () => {
  const c = city(); let poses = 0; c.net.pose = () => { poses++; }; const r = routes.find((q) => q.id === 'potrero'), g = c.start({ mode: roam, route: roam.spotRoute(r.end.x, r.end.z, 0) }), l = c.parts.traffic.lines.findIndex((q) => q.id === r.id);
  run(g, 60, push); assert.equal(g.mode.board(l), true); assert.equal(g.mode.board(l), false);
  poses = 0; let n = 0, aboard = 0; while (g.mode.ride && n < 60 * 600) { g.step(push); n++; if (g.mode.ride === roam.ABOARD) aboard++; }
  assert.equal(g.mode.ride, roam.FOOT, `arrived after ${n / 60} s`); assert.ok(aboard > 60); assert.equal(poses, 0, 'other players do not see a passenger'); const s = g.mode.body.s;
  assert.ok(Math.hypot(s.x - r.start.x, s.z - r.start.z) < 1); assert.ok(g.takeEvents().some((e) => e.type === EV.ARRIVE && e.a === l));
  run(g, 120, push); assert.ok(g.mode.body.s.speed > 1, 'free to skate again');
});

test('every line can be boarded and skipped at once, and nobody is left standing in a junction', () => {
  const c = city(), g = c.start({ mode: roam, route: spot(routes[0]) }), J = c.parts.traffic.junctions;
  c.parts.traffic.lines.forEach((line, l) => {
    run(g, 200, push); assert.ok(g.mode.board(l)); run(g, 60); if (g.mode.ride === roam.ABOARD) assert.ok(!J.people().some((p) => p.who === 0), 'a passenger holds up no cars');
    assert.equal(g.mode.skip(), true); assert.equal(g.mode.skip(), false); const s = g.mode.body.s; assert.ok(Math.hypot(s.x - line.start.x, s.z - line.start.z) < 1);
  });
});

test('roam saves, loads and replays to the same state, aboard and on foot', () => {
  for (const ride of [false, true]) {
    const a = city(9).start({ mode: roam, route: spot(routes[1]) }); run(a, 400, { steer: 20, thr: 127, btn: 4 }); if (ride) a.mode.board(1); run(a, 100, push);
    const kept = JSON.parse(JSON.stringify(a.save())), b = city(9).start({ mode: roam, route: spot(routes[1]) }); b.load(kept); assert.equal(b.hash(), a.hash());
    run(a, 500, push); run(b, 500, push); assert.equal(b.hash(), a.hash(), ride ? 'aboard' : 'on foot');
  }
});

test('the city carries on from roam to an activity and back', () => {
  const c = city(4), plain = city(4); let g = c.start({ mode: roam, route: spot(routes[0]) }); run(g, 300);
  const tick = g.tick, cars = c.parts.traffic.hash(); g = c.start({ mode: mode('run'), route: routes[0] }); assert.equal(g.tick, tick); assert.equal(c.parts.traffic.hash(), cars);
  run(g, 600); assert.ok(g.mode.status.timeMs > 0, 'its own clock started'); g = c.start({ mode: roam, route: spot(routes[0]) }); assert.equal(g.tick, tick + 600);
  plain.clock.run(10); assert.equal(plain.tick, 10);
});

const store = (o = {}) => ({ o, getItem: (k) => o[k] ?? null, setItem: (k, v) => { o[k] = v; } });
test('your skater is kept on the device', () => {
  const s = store(), me = createMe({ storage: s, levels: ['potrero'], modes: ['run', 'race'] }); assert.equal(me.fresh, true); assert.equal(me.stars(), 0);
  assert.equal(me.wear('jacket', 'gold'), false); assert.equal(me.wear('jacket', 'teal'), true); me.add({ metres: 1200, drifts: 3, combo: 900 }); me.stand(5, 6, 1); me.save();
  s.setItem('deathfog.best.run.potrero', '{"rank":"S"}'); s.setItem('deathfog.best.race.potrero', '{"rank":"B"}'); s.setItem('deathfog.goals.potrero', '[true,false,true]');
  const again = createMe({ storage: s, levels: ['potrero'], modes: ['run', 'race'] }); assert.equal(again.fresh, false); assert.equal(again.stars(), 10); assert.equal(again.data.look.jacket, 'teal'); assert.equal(again.color, JACKETS[1][2]); assert.deepEqual(again.data.at, { x: 5, z: 6, h: 1 }); assert.equal(again.data.metres, 1200);
});
test('a damaged or blocked store starts a fresh skater', () => {
  for (const bad of ['{', 'null', '7', '{"look":5,"at":{"x":"a"},"metres":"NaN","drifts":-4}']) { const me = createMe({ storage: store({ 'deathfog.me': bad }) }); assert.equal(me.data.at, null); assert.equal(me.data.metres, 0); assert.equal(me.data.drifts, 0); assert.ok(me.color); }
  const none = createMe({ storage: null }); none.save(); assert.equal(none.stars(), 0);
});

test('the way to every place rolls down or ends at a bus, and following it gets there', () => {
  const traffic = city().parts.traffic, list = createActivities({ world, routes, traffic }), way = createWayfinder({ world, buses: busesOf(list, traffic.lines) }), places = [...new Map(list.map((a) => [a.place, a])).values()];
  assert.equal(way.from(places[0].x, places[0].z), null, 'nowhere to go yet');
  for (const to of places) {
    assert.ok(way.aim(to), to.place);
    for (const at of places) {
      if (at === to) continue; let { x, z } = at, rides = 0, left = Infinity;
      for (let n = 0; ; n++) { // follow the arrows, taking the bus where they end at one
        const w = way.from(x, z), name = `${at.place} to ${to.place}`; assert.ok(w && n < 400, name); assert.ok(w.climb < 25, `${name}: ${w.climb} m to push up`);
        if (w.points.length) { [x, , z] = w.points[Math.min(4, w.points.length - 1)]; assert.ok(w.dist < left + 1, `${name} gets nearer`); left = w.dist; continue; }
        if (w.line < 0) { assert.ok(Math.hypot(x - to.x, z - to.z) < 30, `${name}: arrived`); break; }
        assert.ok(++rides < 3, name); ({ x, z } = traffic.lines[w.line].start); left = Infinity;
      }
    }
  }
  way.clear(); assert.equal(way.from(places[0].x, places[0].z), null);
});

test('a hill above you is reached by bus, a place below you by rolling', () => {
  const traffic = city().parts.traffic, list = createActivities({ world, routes, traffic }), way = createWayfinder({ world, buses: busesOf(list, traffic.lines) }), find = (id) => list.find((a) => a.id === id);
  for (const r of routes) {
    way.aim(find(`run:${r.id}`)); const up = way.from(r.end.x, r.end.z); assert.ok(up.line >= 0, `${r.id}: bus up`); assert.ok(up.dist < 120);
    way.aim(find(`ride:${r.id}`)); const down = way.from(r.start.x, r.start.z); assert.equal(down.line, -1, r.id); assert.ok(down.down > 50); assert.ok(down.climb < 12, `${r.id}: ${down.climb}`);
  }
  way.aim(find('run:ggh-green')); assert.ok(way.from(routes[0].start.x, routes[0].start.z).line >= 0, 'across town by bus');
});
