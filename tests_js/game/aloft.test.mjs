/* The map of a level (game/open/aloft.js): where one may look, what is said about a place, the way out, taps. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { onOutward, reachOf } from '../../site/v3/city/outward.js';
import { onTap, reachAt } from '../../site/v3/city/above.js';
import { setUnits } from '../../site/v3/game/core/units.js';
setUnits('metric'); // the words expected here are in metres

const three = process.env.THREE_PATH, skip = three && registerHooks ? false : 'needs THREE_PATH';
if (!skip) registerHooks({ resolve: (s, c, next) => (s === 'three' ? { url: `file://${three}`, shortCircuit: true } : s.startsWith('three/addons/') ? { url: `file://${three.replace(/build\/[^/]+$/, 'examples/jsm/')}${s.slice(13)}`, shortCircuit: true } : next(s, c)) });
const M = skip ? null : await import('../../site/v3/game/open/aloft.js');
const line = (id, name, pts) => { const px = pts.map((p) => p[0]), pz = pts.map((p) => p[1]), arc = [0]; for (let i = 1; i < px.length; i++) arc.push(arc[i - 1] + Math.hypot(px[i] - px[i - 1], pz[i] - pz[i - 1])); return { id, name, px, pz, length: arc.at(-1),
  project(x, z, a, b, o) { let d = Infinity; for (let i = 0; i < px.length; i++) { const e = Math.hypot(px[i] - x, pz[i] - z); if (e < d) { d = e; o.s = arc[i]; o.d = e; } } return o; } }; };

test('one may look at the roads and a little beside them, never off the land', { skip }, () => {
  const { inside, far } = M.landOf([line('a', 'A', [[1000, 1000], [4000, 1200]])], { x0: 0, z0: 0, x1: 4200, z1: 9000 });
  assert.deepEqual(inside, { x0: 300, z0: 300, x1: 4200, z1: 1900 }); assert.equal(far, 4650);
  assert.equal(M.landOf([line('a', 'A', [[0, 0], [90, 0]])], { x0: -9999, z0: -9999, x1: 9999, z1: 9999 }).far, 3000);
});
test('the haze gets thinner with height and is whole at the street', { skip }, () => {
  assert.equal(M.hazeAt(0), 1); assert.equal(M.hazeAt(150), 1); assert.ok(M.hazeAt(900) < 1); assert.ok(M.hazeAt(9000) > 0 && M.hazeAt(9000) < .3);
});
test('a place is named by the road it is on', { skip }, () => {
  const r = [line('a', 'Tuna Road', Array.from({ length: 40 }, (_, i) => [i * 50, 0]))];
  assert.equal(M.whereabouts(r, 5, 0).words, 'Top of Tuna Road'); assert.equal(M.whereabouts(r, 400, 3).words, 'Tuna Road, 400 m from the top'); assert.equal(M.whereabouts(r, 1200, 0).words, 'Tuna Road, 1.2 km from the top'); assert.equal(M.whereabouts(r, 400, 90).words, 'On a side road');
});
globalThis.addEventListener ||= () => {}; globalThis.removeEventListener ||= () => {};
test('only pulling further out at the limit leads to the Overworld', () => {
  const c = new EventTarget(); let far = false, n = 0; const undo = onOutward(c, () => far, () => n++), wheel = (d) => c.dispatchEvent(Object.assign(new Event('wheel'), { deltaY: d }));
  for (let i = 0; i < 20; i++) wheel(120); assert.equal(n, 0); far = true; for (let i = 0; i < 20; i++) wheel(-120); assert.equal(n, 0); for (let i = 0; i < 20; i++) wheel(120); assert.ok(n > 0);
  undo?.(); n = 0; for (let i = 0; i < 20; i++) wheel(120); assert.equal(n, 0);
});
test('where no page is left one notch more or a small pinch lead out, with the fingers still down, and sliding does not', () => {
  const c = new EventTarget(); let far = false, n = 0; const undo = onOutward(c, () => far, () => n++, () => true), ev = (type, o) => c.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), o)), two = (gap) => { for (const pointerId of [1, 2]) ev('pointermove', { pointerId, clientX: 0, clientY: pointerId === 1 ? 0 : gap }); };
  ev('wheel', { deltaY: 100 }); far = true; ev('wheel', { deltaY: 50 }); assert.equal(n, 0); ev('wheel', { deltaY: 50 }); assert.equal(n, 1); ev('wheel', { deltaY: 99.99999 }); assert.equal(n, 2); ev('wheel', { deltaY: 50 }); ev('wheel', { deltaY: -50 }); ev('wheel', { deltaY: 50 }); assert.equal(n, 2); // back in between begins anew
  n = 0; far = false; for (const pointerId of [1, 2]) ev('pointerdown', { pointerId, pointerType: 'touch', clientX: 0, clientY: pointerId === 1 ? 0 : 300 });
  two(200); assert.equal(n, 0); far = true; two(200); two(185); assert.equal(n, 0); two(170); assert.equal(n, 1); two(100); assert.equal(n, 1); undo();
  n = 0; const stop = onOutward(c, () => true, () => n++, () => true), put = (type, a, b) => { for (const [pointerId, clientY] of [[1, a], [2, b]]) ev(type, { pointerId, pointerType: 'touch', clientX: 0, clientY }); };
  put('pointerdown', 0, 200); for (let i = 1; i <= 23; i++) put('pointermove', i * 10, 200 + i * 8.7); assert.equal(n, 0, 'a slide that ends 15 % closer'); stop();
});
test('San Francisco is left once all of it is in the picture, on a phone a little further out, and never before the view it opens with', () => {
  const opens = Math.hypot(8300 - 3900, 8800, 8000 + 7600); assert.ok(reachOf(2) * .985 > opens * 1.15 && reachOf(2) < 32000); assert.ok(reachOf(.5) > reachOf(2) && reachOf(.5) <= 32000);
});
test('a tap is a tap, a drag is not', () => {
  const c = new EventTarget(); let n = 0; const undo = onTap(c, () => true, () => n++), ev = (t, x) => c.dispatchEvent(Object.assign(new Event(t), { clientX: x, clientY: 9, pointerId: 1, isPrimary: true, button: 0 }));
  ev('pointerdown', 9); ev('pointerup', 10); assert.equal(n, 1); ev('pointerdown', 9); ev('pointerup', 90); assert.equal(n, 1); undo(); ev('pointerdown', 9); ev('pointerup', 9); assert.equal(n, 1);
});
test('a run that is picked fills the picture: up and down a tall one, across a wide one, from above', { skip }, () => {
  const route = { px: [0, 1000, 2000], pz: [0, 40, 0] };
  for (const [wide, along] of [[0.5, 0], [1.8, 2]]) { const v = M.viewOfRun(route, wide, 50, () => 7), d = v.p.map((q, i) => q - v.t[i]); assert.deepEqual(v.t.slice(1, 2), [7]); assert.ok(d[1] > 300); assert.ok(Math.abs(d[along ? 0 : 2]) < 1e-6 && Math.abs(d[along]) > 200, `${wide}: ${d}`); }
});
test('the run chosen on the Overworld holds until the map is moved: sliding or coming closer, not turning', { skip }, () => {
  const at = { x: 10, z: 20, d: 4000 }; assert.ok(M.unmoved(at, { x: 10, z: 20, d: 4000 }) && M.unmoved(at, { x: 12, z: 21, d: 3990 })); assert.ok(!M.unmoved(at, { x: 60, z: 20, d: 4000 })); assert.ok(!M.unmoved(at, { x: 10, z: 20, d: 3000 }));
});
test('from far away a tap on a road with skaters on it means the road', () => { assert.ok(reachAt(300) >= 24, 'a finger near a skater close by means the skater'); assert.ok(reachAt(4000) < 24, 'less than what a road takes'); });
