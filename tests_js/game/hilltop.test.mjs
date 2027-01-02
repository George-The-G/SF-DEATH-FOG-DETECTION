/* What one chooses at the top of a level: as many cars come up as asked, fair to somebody bombing down; the crowd is as big as asked; and the choice stays until it is changed. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as W from '../../site/v3/game/world/index.js';
import { createClimb, inSight, SIGHT, MOST } from '../../site/v3/game/traffic/climb.js';
import { createCrowd, CROWD, FULL } from '../../site/v3/game/npc/crowd.js';
import { createHilltop, hilltopOf, trafficWords, FIRST, CROWDS } from '../../site/v3/game/open/hilltop.js';
import { makeSession } from '../../site/v3/game/core/session.js';
import { createCitySession } from '../../site/v3/game/net/city.js';
import { createNpc } from '../../site/v3/game/npc/skaters.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import * as film from '../../site/v3/game/modes/film.js';
import { makeRoute } from '../../site/v3/game/core/routes.js';

const base = new URL('../../site/v3/', import.meta.url).href, read = async (u) => { const b = readFileSync(fileURLToPath(u)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const STAY = ['jamison-creek', 'mt-hamilton'], IDS = JSON.parse(readFileSync(new URL('game/tracks/catalog.json', base))).tracks.map((t) => t.id).sort((a, b) => STAY.includes(b) - STAY.includes(a)); // LEVELS[0] and [1] stay the same roads however many levels there are
const LEVELS = await Promise.all(IDS.map(async (id) => { const data = await W.loadWorld({ base, dataDir: `game/tracks/${id}/`, buildings: null, read }), run = data.routes.reduce((a, r) => (r.length > a.length ? r : a)); return { id, data, world: W.createWorld(data), run, route: makeRoute(run) }; }));
const OPEN = LEVELS.filter((L) => !L.data.closed); // a road closed to traffic has no cars to check
const session = (seed) => makeSession({ seed, density: 0, todStartMin: 960 }), climb = (L, per5, seed = 1) => createClimb({ graph: L.data.graph, session: session(seed), world: L.world, run: L.run, per5 });

test('the way up is one smooth line on the road, in the cars\' own lane, from beyond the end of the run to beyond its start', () => {
  for (const L of OPEN) {
    const { way: w } = climb(L, 0), sf = {}, d = (i, q) => Math.hypot(w.x[i] - q.x, w.z[i] - q.z); let over = 0;
    assert.ok(d(0, L.route.end) > 150 && d(w.n - 1, L.route.start) > 150, `${L.id}: cars come and go out of sight of both ends`);
    for (let i = 1; i < w.n; i++) {
      assert.ok(Math.abs(d(i, { x: w.x[i - 1], z: w.z[i - 1] }) - 2) < 0.6, `${L.id}: a jump at ${i * 2} m`); const c = Math.cos(w.h[i]), s = Math.sin(w.h[i]); L.world.surface(w.x[i], w.z[i], c, s, sf); assert.ok(sf.onRoad, `${L.id}: off the road at ${i * 2} m`);
      if (i > 170 && i < w.n - 170 && sf.lat * (c * sf.tx + s * sf.tz) < 0.95) over++; // the car's half width
    }
    assert.ok(over <= 3, `${L.id}: over the middle for ${over * 2} m`); // the corner of two streets in Old San Marcos
  }
});

test('as many cars come up as the slider says, never through one another, with uneven gaps', () => {
  for (const [k, L] of LEVELS.entries()) for (const per5 of [20, MOST]) {
    const t = climb(L, per5, k + 2), { p } = t.debug, was = new Float64Array(t.n), marks = [0.2, 0.5, 0.8].map((f) => f * t.way.n * 2), gaps = []; let n = 0, last = 0;
    for (let i = 0; i < 9000; i++) { t.step([]); let a = -1; for (const c of t.debug.row) { for (const m of marks) if (was[c] < m && p[c] >= m && was[c] > 0) { n++; if (m === marks[1]) { gaps.push(i - last); last = i; } } was[c] = p[c]; if (a >= 0) assert.ok(p[a] - p[c] > 4.5, 'bumper to bumper'); a = c; } for (let c = 0; c < t.n; c++) if (!t.debug.row.includes(c)) was[c] = 0; }
    const got = n / marks.length / 3; assert.ok(Math.abs(got - per5) < per5 * (per5 > 50 ? 0.2 : 0.45), `${L.id}: ${got.toFixed(0)} for ${per5}`); assert.ok(Math.max(...gaps) > 3 * (3000 / per5) * 0.7, 'some gaps are long');
  }
});

test('somebody coming down at 55 mph sees or hears the first cars in time, all but the odd one in a tight bend', () => {
  for (const L of OPEN) { const all = [], SEEDS = [4, 5, 6]; let n = 0, tooLate = 0; // how many cars one meets is chance: the mean of three rides; three late ones in a hundred can be chance too, so then twelve more rides decide
   for (const seed of SEEDS) {
    const t = climb(L, 30, seed), w = t.way, V = 24.6, warned = new Map(), first = new Map(), near = []; let met = 0, late = 0, k = w.n - 170;
    for (let i = 0, s = k * 2; s > 340; i++, s -= V / 10) {
      t.step([]); k = Math.round(s / 2); const c = Math.cos(w.h[k]), z = Math.sin(w.h[k]), row = t.debug.row, u = t.unseen(w.x[k], w.z[k], -c * V, -z * V); if (u >= 0 && !warned.has(u)) warned.set(u, i);
      for (const q of row) { const m = s - t.debug.p[q]; if (m > 0 && m < 150 && !first.has(q) && inSight(w, Math.floor(t.debug.p[q] / 2), k)) first.set(q, i); }
      const q = row.find((j) => t.debug.p[j] <= s && t.debug.p[j] > s - 4); if (q === undefined || near.includes(q)) continue; near.push(q); const at = Math.min(first.get(q) ?? i, warned.get(q) ?? i);
      if (near.length > 1 && i - near.at < 30) { near.at = i; continue; } near.at = i; met++; if (i > 20 && i - at < 13) late++; // not a car right behind another one, nor one that was there from the start
    }
    all.push(met); tooLate += late; n = w.n; if (all.length === 3 && tooLate > .02 * all.reduce((a, m) => a + m)) SEEDS.push(...Array.from({ length: 12 }, (_, i) => 7 + i));
   }
    const met = all.reduce((a, m) => a + m) / SEEDS.length, need = Math.min(10, Math.max(3, Math.floor((n * 2 - 680) / 250)));
    assert.ok(met >= need, `${L.id}: met ${met} (< ${need})`);
    const total = all.reduce((a, m) => a + m); assert.ok(tooLate <= .02 * total, `${L.id}: ${tooLate} of ${total} without 1.3 s`); // on any road about 1 car in 200 comes round a tight bend late (40 rides each, 2026-12-28)
  }
});

test('a road closed to traffic never has a car, whatever is asked for', () => {
  const L = LEVELS[0], t = createClimb({ graph: L.data.graph, session: session(1), world: L.world, run: L.run, per5: MOST, closed: true }), all = () => t.near(0, 0, 1e6, []).length;
  t.set(MOST); t.floor(40); for (let i = 0; i < 3000; i++) t.step([]); assert.equal(all(), 0); assert.equal(t.per5, 0);
});

test('a new number changes nothing the player can see; Off leaves the rest of the road empty; floor adds cars and gives them back', () => {
  const L = LEVELS[0], t = climb(L, 60), at = L.route.at(L.route.length / 2), seen = () => t.near(at.x, at.z, SIGHT, []).map((i) => [i, t.view(i, 1, {}).x]), all = () => t.near(0, 0, 1e6, []).length;
  for (let i = 0; i < 300; i++) t.step([]); const before = seen(); assert.ok(before.length > 0);
  t.set(0, at); assert.deepEqual(seen(), before); assert.equal(all(), before.length); t.set(MOST, at); assert.deepEqual(seen(), before); assert.ok(all() > 100);
  t.set(0); assert.equal(all(), 0); for (let i = 0; i < 600; i++) t.step([]); assert.equal(all(), 0, 'nobody comes');
  for (let k = 0; k < 60; k++) { t.set(MOST); const { row, p } = t.debug; for (let j = 1; j < row.length; j++) assert.ok(p[row[j - 1]] - p[row[j]] > 7, 'a fresh road has no two cars in one place'); t.set(0); }
  t.floor(40); assert.ok(all() > 30); assert.equal(t.per5, 0, 'the setting is the player\'s'); t.floor(0); assert.equal(all(), 0);
});

test('the same on every device, from a saved ride too; a car that is taken off the road is gone', () => {
  const L = LEVELS[1], a = climb(L, 80, 9), b = climb(L, 80, 9); for (let i = 0; i < 500; i++) { a.step([]); b.step([]); } assert.equal(a.hash(), b.hash());
  const c = climb(L, 0, 9); c.load(Float64Array.from(JSON.parse(JSON.stringify(Array.from(a.save()))))); assert.equal(c.hash(), a.hash()); for (let i = 0; i < 500; i++) { a.step([]); c.step([]); } assert.equal(c.hash(), a.hash()); assert.equal(c.per5, 80);
  const i = a.near(0, 0, 1e6, [])[5], v = a.view(i, 1, {}), o = a.take(i); assert.ok(Math.abs(o.x - v.x) < 0.1 && o.speed > 0); assert.ok(a.view(i, 1, {}).parked); assert.equal(a.take(i), null); a.step([]);
});

test('each crowd is bigger than the one before, all the way down, and Skate event is a crowd as before', () => {
  for (const L of LEVELS) {
    const per = CROWDS.filter((c) => c[0] !== 'none').map(([full]) => [3, 4, 5].reduce((sum, seed) => { // the mean of three rides: whom one meets is chance
      const s = session(seed), traffic = climb(L, 0, seed), crowd = createCrowd({ graph: L.data.graph, session: s, world: L.world, traffic, size: CROWD.low, crowds: true, run: L.run }), V = 20, met = new Set(), near = [], P = {}, v = {}, end = Math.min(L.route.length, 4000); crowd.set(full);
      for (let d = 0; d < end; d += V / 10) { L.route.at(d, P); crowd.step({ x: P.x, z: P.z, vx: P.tx * V, vz: P.tz * V, h: Math.atan2(P.tz, P.tx) }); for (const i of crowd.near(P.x, P.z, 12, near)) met.add(crowd.view(i, 1, v).id); }
      return sum + met.size / (end / V / 60) / 3;
    }, 0));
    assert.ok(per[0] >= 3 && per[0] < 18 && per[3] > 30, `${L.id}: ${per.map(Math.round)}`); for (let k = 1; k < 4; k++) assert.ok(per[k] > per[k - 1] * 1.15, `${L.id}: ${per.map(Math.round)}`);
  }
});

test('a smaller crowd is made far from the player, and a saved ride keeps the size', () => {
  const L = LEVELS[0], make = () => createCrowd({ graph: L.data.graph, session: session(5), world: L.world, traffic: climb(L, 0), size: CROWD.high, crowds: true, run: L.run }), c = make(), P = L.route.at(900), at = { x: P.x, z: P.z, vx: 0, vz: 0, h: 0 };
  for (let i = 0; i < 200; i++) c.step(at); const close = c.near(P.x, P.z, 60, []), all = c.near(P.x, P.z, 1e4, []).length; c.set('light'); const left = c.near(P.x, P.z, 1e4, []); for (const i of close) assert.ok(left.includes(i)); assert.ok(left.length < all);
  const d = make(); d.load(c.save()); assert.equal(d.full, 'light'); const old = c.save(); old.pop(); d.load(old); assert.equal(d.full, 'event', 'a ride saved before there was a choice');
  const plain = () => createCrowd({ graph: L.data.graph, session: session(5), world: L.world, traffic: climb(L, 0), size: 24, run: L.run }), e = plain(), f = plain(); e.set('light'); e.step(at); f.load(e.save()); assert.equal(f.full, 'light'); assert.deepEqual(f.save(), e.save());
});

test('None is nobody at all, at once and all the way down, also from a saved ride; the film car still finds somebody', () => {
  for (const L of LEVELS) {
    const c = createCrowd({ graph: L.data.graph, session: session(5), world: L.world, traffic: climb(L, 0), size: CROWD.high, crowds: true, run: L.run }), P = {}, ride = (from, to) => { let most = 0; for (let d = from; d < to; d += 2) { L.route.at(d, P); c.step({ x: P.x, z: P.z, vx: P.tx * 20, vz: P.tz * 20, h: Math.atan2(P.tz, P.tx) }); most = Math.max(most, c.near(0, 0, 1e6, []).length); } return most; };
    assert.ok(ride(0, 200) > 5); c.set('none'); assert.equal(c.near(0, 0, 1e6, []).length, 0); assert.equal(ride(200, 1500), 0, L.id); c.load(JSON.parse(JSON.stringify(c.save()))); assert.equal(c.full, 'none'); assert.equal(ride(1500, 1700), 0);
    c.floor('light'); assert.equal(c.full, 'none'); assert.ok(ride(0, 20) > 1, `${L.id}: there from the start`); c.load(JSON.parse(JSON.stringify(c.save()))); assert.ok(ride(20, 300) > 1); c.floor(''); assert.equal(ride(300, 900), 0, 'and gone after the event');
    c.set('event'); L.route.at(900, P); c.step({ x: P.x, z: P.z, vx: 0, vz: 0, h: Math.atan2(P.tz, P.tx) }); assert.equal(c.near(P.x, P.z, 40, []).length, 0, 'nobody appears beside the player'); c.set('light'); assert.ok(ride(900, 1000) > 1); c.floor('light'); c.floor(''); assert.equal(c.full, 'light'); assert.ok(ride(1000, 1050) > 1);
  }
});

test('the film car films somebody on a road without a crowd', () => {
  const L = LEVELS[0], g = createCitySession({ F: { createTraffic: (o) => createClimb({ ...o, run: L.run }), createNpc, createBody, createScore }, data: { ...L.data, run: L.run }, world: L.world, density: 0, seed: 3, weatherId: 'any', epochMs: 0, crowd: CROWD.med, crowds: true }).start({ mode: film, route: L.route });
  g.parts.crowd.set('none'); let some = false; for (let i = 0; i < 1200 && !some; i++) { g.step({ steer: 0, thr: 0, btn: 0 }); some = g.mode.subject({}, 1); } assert.ok(some);
});

test('the choice: safe from anything stored, kept, put in place after the panel, and an event starts after that', () => {
  assert.deepEqual(hilltopOf(null), FIRST); assert.deepEqual(hilltopOf({ traffic: 1e9, crowd: 'constructor' }), { ...FIRST, traffic: MOST }); assert.deepEqual(hilltopOf({ traffic: 'x', crowd: 'large' }), { ...FIRST, traffic: 0, crowd: 'large' });
  assert.equal(trafficWords(0), 'Off'); assert.match(trafficWords(20), /^20 cars in 5 minutes, about one every 15 seconds$/); assert.match(trafficWords(1), /^1 car /); assert.deepEqual(CROWDS.map((c) => c[0]).sort(), Object.keys(FULL).sort());
  const kept = new Map(), storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, log = [], traffic = { per5: 0, set(v) { this.per5 = v; log.push(`cars ${v}`); } }, crowd = { full: 'event', set(v) { this.full = v; log.push(v); } }; let panel;
  const h = createHilltop({ storage, menu: { showPanel: (p) => { panel = p; }, hide: () => log.push('hide') }, go: { parts: () => ({ traffic, crowd }), at: () => ({ x: 0, z: 0 }), hold: () => log.push('hold'), resume: () => log.push('resume'), changed: () => log.push('changed') } });
  h.apply(); assert.deepEqual(log.splice(0), ['medium', 'changed']); h.apply(); assert.deepEqual(log, []);
  h.open({ head: 'Top', sections: [{ kind: 'act', cards: [{ id: 'race', name: 'Race' }] }], onPick: (_, id) => log.push(id) }); assert.equal(panel.sections[0].kind, 'act');
  panel.onSlide('traffic', 35); panel.onPick('hilltop-crowd', 'light'); assert.deepEqual(log.splice(0), ['hold']); panel.onPick('act', 'race'); assert.deepEqual(log, ['hide', 'resume', 'cars 35', 'light', 'changed', 'race']);
  assert.deepEqual(createHilltop({ storage, menu: {}, go: {} }).value, { traffic: 35, crowd: 'light', company: 'none' }); assert.equal(h.label, '35 cars · Light crowd');
});
