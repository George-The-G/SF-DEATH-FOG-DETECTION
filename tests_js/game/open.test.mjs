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
import { spotRoute } from '../../site/v3/city/levels.js';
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
    if (!r.of) assert.ok(of.some((a) => a.kind === 'ride' && a.line >= 0), `${r.id} has a bus`);
    const at = activitiesAt(list, r.start.x, r.start.z); assert.ok(at.some((a) => a.modeId === 'run' && a.level === r.id), `${r.id}: landing at the top offers its hill run`);
    const end = activitiesAt(list, r.end.x, r.end.z); if (!r.of) assert.ok(end.some((a) => a.kind === 'ride' && a.level === r.id), `${r.id}: the end of the run offers the bus up`);
  }
  for (const a of list) { assert.ok([a.x, a.y, a.z, a.h].every(Number.isFinite), a.id); if (a.modeId) assert.ok(mode(a.modeId), a.id); assert.ok(world.surface(a.route.start.x, a.route.start.z, 0, 0, {}).y > world.surface(a.route.end.x, a.route.end.z, 0, 0, {}).y, a.id); }
  for (const m of ['film', 'car', 'bus_line', 'bus_crazy']) assert.ok(list.some((a) => a.modeId === m), m);
  assert.deepEqual(activitiesAt(list, 0, 0), []);
});

test('the bus takes you from the bottom to the start of its run', () => {
  const c = city(); let poses = 0; c.net.pose = () => { poses++; }; const r = routes.find((q) => q.id === 'potrero'), g = c.start({ mode: roam, route: roam.spotRoute(r.end.x, r.end.z, 0) }), l = c.parts.traffic.lines.findIndex((q) => q.id === r.id);
  run(g, 60, push); const b0 = g.mode.body.s, at = [b0.x, b0.z, b0.h]; run(g, 30, push); assert.equal(g.mode.put(...at, 6), true); assert.deepEqual([b0.x, b0.z, b0.h], at); assert.ok(Math.abs(b0.speed - 6) < 0.1); assert.equal(g.mode.board(l), true); assert.equal(g.mode.put(...at), false, "not while he waits for the bus or rides it"); assert.equal(g.mode.board(l), false);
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
test('the steering area is kept with the board, within what a thumb can use', () => {
  const s = store(), me = createMe({ storage: s }); assert.equal(me.board.steer, 0.3); me.setBoard({ steer: 0.2 }); assert.equal(createMe({ storage: s }).board.steer, 0.2);
  me.setBoard({ steer: 9 }); assert.equal(me.board.steer, 0.4); me.setBoard({ steer: 0 }); assert.equal(me.board.steer, 0.12); me.setBoard({ steer: NaN }); assert.equal(me.board.steer, 0.3);
});
test('a damaged or blocked store starts a fresh skater', () => {
  for (const bad of ['{', 'null', '7', '{"look":5,"at":{"x":"a"},"metres":"NaN","drifts":-4}']) { const me = createMe({ storage: store({ 'deathfog.me': bad }) }); assert.equal(me.data.at, null); assert.equal(me.data.metres, 0); assert.equal(me.data.drifts, 0); assert.ok(me.color); }
  const none = createMe({ storage: null }); none.save(); assert.equal(none.stars(), 0);
});

/* go where the arrow at the top of the screen points, 3 m at a time, taking the bus when one is offered; how it ended */
function follow(way, list, lines, to, x, z) {
  let rides = 0, climb = 0;
  for (let n = 0; n < 4000; n++) {
    const here = activitiesAt(list, x, z); if (here.some((a) => a.place === to.place)) return { ok: true, climb };
    const w = way.from(x, z); if (!w) return { ok: false, why: 'no way', x, z }; if (!n) climb = w.climb;
    if (w.line >= 0 && here.some((a) => a.kind === 'ride')) { if (++rides > 2) return { ok: false, why: 'riding in circles', x, z }; ({ x, z } = lines[w.line].start); continue; }
    const p = w.head, d = Math.hypot(p[0] - x, p[2] - z); if (d < 0.5) return { ok: false, why: `the arrows end, bus ${w.line}`, x, z };
    x += (p[0] - x) / d * Math.min(3, d); z += (p[2] - z) / d * Math.min(3, d);
  }
  return { ok: false, why: 'going round', x, z };
}

test('following the arrows gets you from every place to every other, with a bus offered where they end', () => {
  const traffic = city().parts.traffic, list = createActivities({ world, routes, traffic }), way = createWayfinder({ world, buses: busesOf(list, traffic.lines) }), places = [...new Map(list.map((a) => [a.place, a])).values()];
  assert.equal(way.from(places[0].x, places[0].z), null, 'nowhere to go yet'); const bad = [];
  for (const to of places) for (const at of places) {
    if (at === to) continue; assert.ok(way.aim(to), to.place); const f = follow(way, list, traffic.lines, to, at.x, at.z);
    if (!f.ok) bad.push([at.place, to.place, f.why, f.x | 0, f.z | 0].join(' ')); else assert.ok(f.climb < 25, `${at.place} to ${to.place}: ${f.climb} m to push up`);
  }
  assert.deepEqual(bad, []); way.clear(); assert.equal(way.from(places[0].x, places[0].z), null);
});

test('and from streets all over the two districts, where some lie almost on top of each other', () => {
  const traffic = city().parts.traffic, list = createActivities({ world, routes, traffic }), way = createWayfinder({ world, buses: busesOf(list, traffic.lines) }), g = data.graph, bad = []; let n = 0;
  const near = (e) => routes.some((r) => Math.hypot(g.px[g.polyOff[e]] - r.start.x, g.pz[g.polyOff[e]] - r.start.z) < 1800);
  for (let e = 7; e < g.nEdges; e += 31) {
    if (!near(e)) continue; const to = list.find((a) => a.id === ['run:potrero', 'run:ggh-green', 'ride:ggh-red'][n++ % 3]), p = (g.polyOff[e] + g.polyOff[e + 1]) >> 1; way.aim(to);
    const f = follow(way, list, traffic.lines, to, g.px[p], g.pz[p]); if (!f.ok) bad.push([e, to.id, f.why, f.x | 0, f.z | 0].join(' '));
  }
  assert.ok(n > 100, `${n} streets`); assert.deepEqual(bad, []);
});

test('a hill above you is reached by bus, a place below you by rolling', () => {
  const traffic = city().parts.traffic, list = createActivities({ world, routes, traffic }), way = createWayfinder({ world, buses: busesOf(list, traffic.lines) }), find = (id) => list.find((a) => a.id === id);
  for (const r of routes.filter((q) => !q.of)) {
    way.aim(find(`run:${r.id}`)); const up = way.from(r.end.x, r.end.z); assert.ok(up.line >= 0, `${r.id}: bus up`); assert.ok(up.dist < 120);
    way.aim(find(`ride:${r.id}`)); const down = way.from(r.start.x, r.start.z); assert.equal(down.line, -1, r.id); assert.ok(down.down > 50); assert.ok(down.climb < 12, `${r.id}: ${down.climb}`);
  }
  way.aim(find('run:ggh-green')); assert.ok(way.from(routes[0].start.x, routes[0].start.z).line >= 0, 'across town by bus');
});

test('rolling the wrong way along a street soon brings a fresh way', () => {
  const traffic = city().parts.traffic, list = createActivities({ world, routes, traffic }), buses = busesOf(list, traffic.lines), way = createWayfinder({ world, buses }), fresh = createWayfinder({ world, buses }), to = list.find((a) => a.id === 'run:potrero'), g = data.graph, o = {}; let n = 0;
  way.aim(to);
  for (let e = 3; e < g.nEdges; e += 97) {
    const L = g.edgeLen[e]; if (L < 80) continue; n++; way.clear(); way.aim(to); fresh.aim(to);
    world.road.along(e, L / 2, 0, o); const w0 = way.from(o.x, o.z); if (!w0) continue; world.road.along(e, L / 2 + 5, 0, o); const back = way.from(o.x, o.z).dist > w0.dist ? 1 : -1;
    for (let d = 0; d < L / 2 - 8; d += 3) { world.road.along(e, L / 2 + back * d, 0, o); const w = way.from(o.x, o.z); if (d > 30) { fresh.aim(to); assert.ok(w.climb < fresh.from(o.x, o.z).climb + 25, `street ${e}`); } }
  }
  assert.ok(n > 50);
});

test('a generated level: every event is offered at the top of each run, and no bus', async () => {
  for (const id of ['mt-hamilton', 'tuna-canyon', 'old-san-marcos', 'jamison-creek']) {
    const dir = `game/tracks/${id}/`, d = await W.loadWorld({ base: new URL('../../site/v3/', import.meta.url).href, dataDir: dir, buildings: `${dir}buildings.bin`, read }), w = W.createWorld(d), list = createActivities({ world: w, routes: d.routes, traffic: { lines: [{ id: d.routes[0].id, stops: [{ end: 'low', x: 0, z: 0, h: 0 }] }] }, level: true });
    assert.ok(!list.some((a) => a.kind === 'ride' || a.kind === 'bus'));
    for (const r of d.routes) { const p = makeRoute(r).start, here = activitiesAt(list, p.x, p.z); for (const m of ['run', 'race', 'group', 'film', 'car']) assert.ok(here.some((a) => a.modeId === m && a.route.id === r.id), `${id}: ${m} on ${r.id}`); }
  }
});

test('one can get off the bus on the way, and stop waiting for one', () => {
  const g = city().start({ mode: roam, route: spot(routes[0]) }); assert.equal(g.mode.off(), false); let n = 0;
  assert.ok(g.mode.board(0)); while (g.mode.ride !== roam.ABOARD && n++ < 60 * 600) run(g, 1); run(g, 60); const { x, z } = g.mode.body.s; assert.equal(g.mode.ride, roam.ABOARD);
  assert.equal(g.mode.off(), true); assert.equal(g.mode.ride, roam.FOOT); const s = g.mode.body.s; assert.ok(Math.hypot(s.x - x, s.z - z) < 1 && s.speed === 0); run(g, 120, push); assert.ok(g.mode.body.s.speed > 1, 'free to skate');
});

test('a place on the map takes you where its activity is on offer, and the parked cars are down the street from a hilltop', () => {
  const list = createActivities({ world, routes, traffic: city().parts.traffic });
  for (const a of list) {
    const down = spotRoute(world, a.x, a.z).start; assert.ok(activitiesAt(list, down.x, down.z).some((q) => q.place === a.place), `${a.id}: landing there offers it`);
    if (a.kind === 'film' || a.kind === 'bumper') assert.ok(list.some((q) => q.kind === 'hill' && Math.hypot(q.x - a.x, q.z - a.z) < 100), `${a.id} is near a hilltop`);
  }
});
