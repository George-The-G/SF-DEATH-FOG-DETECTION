/** The Compare tab of the animations playground: every side rides its own board and its own numbers under the same thumb, and any setting can be compared without writing anything. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as now from '../../site/v3/game/skater/player2.js';
import { BRACE } from '../../site/v3/game/skater/slide_sense.js';
import { MEASURES, MOST, RIDES, ROADS, createCompare, missing, offered, oneSetting, put, ready, settingOf, valueOf } from '../../site/v3/animations/compare.js';
import { COMPARISONS } from '../../site/v3/animations/comparisons.js';
import { SHOWS } from '../../site/v3/animations/shows.js';
import { baseOf } from '../../site/v3/game/open/settings.js';

const go = (c, s = 5, more = {}) => { const C = createCompare({ alone: true, ...more }); C.load(c); C.reset(); for (let k = 0; k < s * 60; k++) C.step(1 / 60 / C.set.pace); return C; }, xs = (C) => C.riders.map((q) => q.body.sim.s.x);

test('the ready comparisons: ids once, words for George, and what this checkout has rides with whole numbers', () => {
  assert.equal(new Set(COMPARISONS.map((c) => c.id)).size, COMPARISONS.length); for (const c of COMPARISONS) assert.ok(c.name && c.look && c.sides.length > 1 && c.sides.length <= MOST, c.id);
  for (const id of ['bracing', 'wheels', 'wobble']) assert.ok(ready().some((c) => c.id === id), `${id}: ${missing(COMPARISONS.find((c) => c.id === id))}`);
  for (const c of ready()) { const C = go(c.id, 5, { before: now }); assert.equal(C.riders.length, c.sides.length); for (const q of C.riders) for (const [k, v] of Object.entries(C.numbers(q))) assert.ok(v === null ? k === 'turn' || k === 'room' || (k === 'apart' && !c.sides.some((q) => q.whole)) || (k === 'pull' && c.grab === undefined) || (k === 'tips' && c.ride !== 'shoves') || (k === 'chaos' && !c.sides.some((q) => q.chaos)) : Number.isFinite(v), `${c.id} ${k} ${v}`); }
});
test('sides that are the same ride the same, bit for bit, the old one on the same code too', () => {
  for (const ride of Object.keys(RIDES).filter((r) => r !== 'steer')) { const [a, b, c] = xs(go({ ride, road: 'bad', sides: [{ name: 'A' }, { name: 'B' }, { name: 'Old', old: true }] }, 4, { before: now })); assert.equal(a, b, ride); assert.equal(a, c, ride); }
});
test('a number of the code turned for one side is that side\'s alone, and is put back', () => {
  const was = { ...BRACE }, off = { 'slide_sense.BRACE.on': false }, both = (a, b) => xs(go({ ride: 'slides', mph: 27, steep: 0.09, hold: 550, sides: [{ name: 'A', tune: a }, { name: 'B', tune: b }] }));
  const [a, b] = both(off, undefined), [c, d] = both(undefined, off); assert.notEqual(a, b); assert.equal(a, d); assert.equal(b, c); assert.deepEqual(BRACE, was);
});
test('without beta\'s code the old side stays away; what is not here is named', () => {
  assert.equal(createCompare().load('wheels').set.sides.length, 2); assert.equal(createCompare({ before: now }).load('wheels').set.sides.length, 3);
  assert.deepEqual(missing({ ride: 'carves', sides: [{ set: { 'deck.nothing': 1, 'deck.wb': 99, 'bushing.shape': 'round' }, tune: { 'pose.STYLE.nothing': 1 } }] }), ['setting deck.nothing', "deck.wb can't be 99", "bushing.shape can't be round", 'number pose.STYLE.nothing']); assert.throws(() => createCompare().load('nothing'));
});
test('every setting of the board page can be compared by itself: its sides differ in it, and it rides at both ends', () => {
  for (const q of offered()) {
    const c = oneSetting(q.key); assert.deepEqual(missing(c), [], q.key); assert.ok(RIDES[c.ride] && ROADS[c.road]); const C = createCompare().load(c), v = C.set.sides.map((s) => valueOf(C.boardOf(s), q.key)); assert.equal(new Set(v).size, v.length, `${q.key} ${v}`);
    for (const x of q.list ? [] : [q.min, q.max]) { const b = baseOf('double'); put(b, q.key, x); const at = valueOf(b, q.key); assert.ok(at >= q.min - 0.1 && at <= q.max + 0.1, `${q.key} ${x} ${at}`); /* the rest of the board may stop it before the end */ const R = go({ ride: 'carves', sides: [{ name: 'A', set: { [q.key]: x } }] }, 0.5); assert.ok(Number.isFinite(xs(R)[0]), `${q.key} ${x}`); }
  }
  for (const k in SHOWS) assert.ok(settingOf(k) && RIDES[SHOWS[k][0]] && ROADS[SHOWS[k][1]] && MEASURES[SHOWS[k][2]], `${k}: run node tools/play/compare.mjs best --all`);
});
test('one truck or bushing alone, and so much more than the board has', () => {
  const b = baseOf('double'), rear = b.build.rear.angle, front = b.build.front.angle; put(b, 'truck.angle.rear', '+8'); assert.equal(b.build.rear.angle, rear + 8); assert.equal(b.build.front.angle, front); put(b, 'bushing.duro.bs', 80); assert.equal(b.build.front.bs.duro, 80); assert.notEqual(b.build.front.rs.duro, 80);
});
test('what "Copy setup" gives loads again as it was', () => { const C = createCompare({ before: now }).load('one:truck.angle'); C.set.sides[0].set['wheels.duro'] = 90; const D = createCompare({ before: now }).load(JSON.parse(C.line())); assert.deepEqual(D.set.sides, C.set.sides); assert.equal(D.set.ride, C.set.ride); });
test('steering: the thumb reaches every side, and slow motion does not change a ride', () => {
  const C = createCompare().load({ ride: 'steer', sides: [{ name: 'A' }, { name: 'B' }] }); C.reset(); C.down(0, 0); C.move(60, 0); for (let k = 0; k < 60; k++) C.step(1 / 60); assert.ok(C.riders.every((q) => Math.abs(q.logs.lean.at(-1)) > 0.3)); C.up();
  const ride = (pace) => xs(go({ ride: 'carves', pace, sides: [{ name: 'A' }] }, 3))[0]; assert.ok(Math.abs(ride(1) - ride(0.5)) < 0.15);
});
test('the full skeleton rides beside today\'s body: that one rides as it does alone, and where it loses the skeleton it lies on the road', () => {
  const alone = go({ id: 'x', name: '', ride: 'slide', lb: 180, shape: 'none', mph: 28, up: -40, hold: 1000, way: 1, sides: [{ name: 'a' }], once: 4.3 }, 4.2), C = go('wholefall', 4.2), [a, b] = C.riders; for (const q of [a, b]) assert.equal(q.body.s.x, alone.riders[0].body.s.x);
  assert.ok(!a.whole && b.whole.down > 0); assert.ok(b.whole.now.j[1] < 0.35, `hips ${b.whole.now.j[1]} m over the road`);
  for (const q of [a, b]) C.draw(q, 1, 0, {}); assert.ok(!a.pose.fallen && b.pose.fallen === b.whole.now, 'and it is drawn');
  const R = go('whole', 3.3).riders[1]; assert.equal(R.whole.down, 0); assert.ok(R.whole.now.j[1] > 0.5 && R.whole.now.j.every(Number.isFinite));
});
