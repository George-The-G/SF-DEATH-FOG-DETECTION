import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrail, whyEnded, thin, backWords } from '../../site/v3/city/trail.js';

const box = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
function page(storage, hot) {
  const heard = { win: {}, doc: {} }, target = (o) => ({ addEventListener: (t, f) => { (o[t] ||= []).push(f); } });
  const win = { ...target(heard.win), document: { ...target(heard.doc), hidden: false }, localStorage: storage, claude: hot && { hot } };
  return { win, fire: (t, e = {}) => heard.win[t].forEach((f) => f(e)) };
}
const at = { x: 10.123, z: -5, h: 1, speed: 9, mode: 'group', goal: '' };
/* one visit: made at t0, seen again at t1; end: what happens last */
function visit(storage, t0, t1, { riding = true, end = () => {}, version = 'a', hot, settle = true } = {}) {
  let t = t0; const p = page(storage, hot), tr = createTrail({ win: p.win, page: version, now: () => t, idb: null });
  tr.start(() => ({ riding, place: riding ? at : null, counts: [1, 2, 3, 4] })); if (settle) tr.settled(); t = t1; tr.report(); end(p, tr); tr.stop(); return tr;
}

test('a page that vanished during a ride was a crash, and the player goes back there', () => {
  const s = box(); visit(s, 0, 200e3); const tr = visit(s, 210e3, 211e3);
  assert.equal(tr.exit.why, 'crash'); assert.equal(tr.exit.secs, 200); assert.equal(tr.exit.away, 10);
  const u = visit(s, 212e3, 213e3, { settle: false }); assert.deepEqual([u.back.x, u.back.z, u.back.mode], [10.12, -5, 'group']);
});
test('leaving from the map means the map next time', () => { const s = box(); visit(s, 0, 9e3, { riding: false, end: (p) => p.fire('pagehide') }); const tr = visit(s, 10e3, 11e3, { settle: false, riding: false }); assert.equal(tr.exit.why, 'left'); assert.equal(tr.back, null); });
test('a new version of the page is told from a crash, by its address or by the host', () => {
  const s = box(); visit(s, 0, 9e3); assert.equal(visit(s, 10e3, 11e3, { version: 'b' }).exit.why, 'update');
  assert.equal(visit(s, 12e3, 13e3, { version: 'b', hot: { data: { deathfog: 1 }, snapshot() {}, ready: (f) => f({ deathfog: 1, place: at }) } }).exit.why, 'update');
});
test('the host carries the place across an update when storage is blocked', () => { const tr = visit(null, 0, 1e3, { settle: false, riding: false, hot: { data: null, ready: (f) => f({ deathfog: 1, place: at }) } }); assert.equal(tr.back.z, -5); });
test('an old ride is not picked up again', () => { const s = box(); visit(s, 0, 9e3); assert.equal(visit(s, 40 * 60e3, 41 * 60e3, { settle: false, riding: false }).back, null); });
test('a place that breaks the page twice is given up', () => {
  const s = box(); visit(s, 0, 100e3); const b = []; for (let k = 1; k < 4; k++) b.push(!!visit(s, 100e3 + k * 10e3, 101e3 + k * 10e3, { riding: false, settle: false }).back);
  assert.deepEqual(b, [true, true, false]);
});
test('a visit that dies before the player is back still owes them the place', () => { const s = box(); visit(s, 0, 100e3); visit(s, 101e3, 105e3, { riding: false, settle: false }); assert.ok(visit(s, 106e3, 107e3, { riding: false, settle: false }).back); });
test('errors are kept once each, and the record stays small', () => {
  const s = box(); let t = 0; const p = page(s), tr = createTrail({ win: p.win, now: () => (t += 5000), idb: null }); tr.start(() => ({ riding: true, place: at, counts: [100, 100, 100, 1.5] }));
  for (let i = 0; i < 1500; i++) { p.fire('error', { message: 'boom', filename: 'x/a.js', lineno: 3 }); tr.report(); } tr.stop();
  const r = tr.report(); assert.equal(r.now.errors.length, 1); assert.ok(r.now.samples.length <= 121); assert.ok(r.now.samples[0][0] < 60); assert.ok(s.getItem('deathfog.trail').length < 9000);
});
test('the page loads itself again twice in five minutes, not a third time, and never uncounted', () => {
  const s = box(), ask = (t, st = s) => { const tr = createTrail({ win: page(st).win, now: () => t, idb: null }); return tr.mayReload(); };
  assert.deepEqual([ask(0), ask(8e3), ask(16e3), ask(200e3), ask(301e3)], [true, true, false, false, true]); assert.equal(ask(0, null), false);
});
test('the rest', () => { assert.equal(whyEnded(null), 'first'); assert.equal(whyEnded({ hidden: true }), 'background'); assert.equal(whyEnded({ lost: true, bye: true }), 'graphics'); assert.equal(thin([1, 2, 3], 5).length, 3); assert.match(backWords({ why: 'update' }), /New version/); });
