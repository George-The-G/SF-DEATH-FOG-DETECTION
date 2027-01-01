/* The view while a moment is chosen (render/timecam.js): how much of the way it shows, and how it moves by hand. Needs three. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTimeCam, MOST_OUT, SHARE } from '../../site/v3/game/render/timecam.js';
let THREE = null; for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }

const bend = (k) => { const a = k / 40 * 2.2; return { x: 90 * Math.sin(a), y: 0, z: 90 - 90 * Math.cos(a) }; }, straight = (k) => ({ x: k * 5, y: 0, z: 0 });
function open(line, aspect, more = {}) {
  const camera = new THREE.PerspectiveCamera(60, aspect, 0.1, 5000), way = Array.from({ length: 41 }, (_, k) => line(k)), cam = createTimeCam({ THREE, camera, groundAt: () => 0, ...more }), at = (k) => { const a = way[Math.max(0, k - 1)], b = way[Math.max(1, k)]; return [{ ...way[k] }, Math.atan2(b.z - a.z, b.x - a.x)]; };
  camera.position.set(way[40].x - 5, 3, way[40].z); camera.lookAt(way[40].x, 1, way[40].z); camera.updateMatrixWorld(); cam.begin(way);
  const go = (k, n = 90, home = 0, moving = false) => { const [s, h] = at(k); for (let i = 0; i < n; i++) cam.update(s, h, 1 / 30, home, moving); return s; }, on = (o) => { const v = new THREE.Vector3(o.x, 0.95, o.z).project(camera); return v; };
  return { camera, cam, way, go, on };
}
const run = { skip: !THREE && 'three is not installed' };
test('the first view shows half of the way or more, upright and sideways, and is not far out', run, () => {
  for (const line of [straight, bend]) for (const aspect of [0.5, 1.78, 2.16]) { const o = open(line, aspect); o.go(40); assert.ok(o.cam.share >= SHARE - 0.1, `${line.name} ${aspect}: ${o.cam.share}`); assert.ok(o.cam.zoom > 1 && o.cam.zoom <= MOST_OUT); }
});
test('the whole way is in the picture from above, with now at the right or at the bottom, and then it is back to you', run, () => {
  for (const line of [straight, bend]) for (const aspect of [0.5, 1.78]) { const o = open(line, aspect); o.go(40); const was = o.camera.position.clone(); assert.equal(o.cam.whole(), true); o.go(40, 150); assert.ok(o.cam.share > 0.99); const a = o.on(o.way[0]), b = o.on(o.way[40]); assert.ok(aspect > 1 ? b.x > a.x : b.y < a.y); assert.equal(o.cam.whole(), false); o.go(40, 200); assert.ok(o.camera.position.distanceTo(was) < 0.5); }
});
test('the road goes with the finger, and the picture comes along when he would leave it', run, () => {
  const o = open(straight, 0.5); const s = o.go(40), a = o.on(s), tall = 800, wide = 400; o.cam.pan(60, 40, tall); o.go(40); const b = o.on(s); assert.ok(o.cam.held); assert.ok(Math.abs((b.x - a.x) / 2 * wide - 60) < 20, `${(b.x - a.x) / 2 * wide}`); assert.ok(Math.abs((a.y - b.y) / 2 * tall - 40) < 20, `${(a.y - b.y) / 2 * tall}`);
  o.go(10, 150, 0, true); const c = o.on(o.way[10]); assert.ok(c.z < 1 && Math.abs(c.x) < 0.95 && Math.abs(c.y) < 0.95); for (let i = 0; i < 500; i++) o.cam.pan(300, 300, tall); o.go(10); assert.ok(Math.min(...o.way.map((q) => Math.hypot(q.x - o.camera.position.x, q.z - o.camera.position.z))) < 80, 'never off into the country');
  o.go(10, 60, 1); assert.equal(o.cam.held, false); assert.ok(o.camera.position.x < o.way[10].x, 'behind him again on the way back');
});
test('all of him stays in the picture, over the controls, also on a low screen', run, () => {
  for (const line of [straight, bend]) for (const [aspect, part] of [[0.46, 0.22], [2.57, 0.37]]) { const o = open(line, aspect); o.cam.clear(part); const v = o.on(o.go(40)); assert.ok(Math.abs(v.x) < 0.72 && v.y > part * 2 - 1 + 0.1, `${v.x} ${v.y}`); }
});
test('moving it over a hill is smooth', run, () => {
  const o = open((k) => ({ x: k * 12, y: k * -1.7, z: 0 }), 0.5); o.go(40); o.cam.pan(0, 3, 800); o.go(40, 30); let last = o.camera.position.clone(), most = 0; for (let i = 0; i < 120; i++) { o.cam.pan(0, 3, 800); o.go(40, 1); const d = o.camera.position.distanceTo(last); if (i) most = Math.max(most, d); last = o.camera.position.clone(); } assert.ok(most < 0.4, `${most} m in a frame`);
});
test('it looks over a low tree in between', run, () => {
  const bare = open(straight, 0.5); bare.go(40); const p = bare.camera.position, m = { x: (p.x + 200) / 2, z: p.z / 2 }, S = { n: 1, x: [m.x], z: [m.z], h: [3.4], r: [1.2] }, o = open(straight, 0.5, { trees: () => S }); o.go(40); const q = o.camera.position, k = (m.x - 200) / (q.x - 200);
  assert.ok(Math.abs(200 + (q.x - 200) * k - m.x) > 9 || Math.abs(q.z * k - m.z) > 1.2 || 0.95 + (q.y - 0.95) * k > 3.2);
});
