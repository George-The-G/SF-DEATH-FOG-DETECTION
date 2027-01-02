/* The camera beside the skater while a panel is up: only the picture's camera moves, it keeps clear of what stands about, and gives its place back. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHero } from '../../site/v3/game/render/hero.js';
const THREE = await import(process.env.THREE_PATH ? `file://${process.env.THREE_PATH}` : 'three').catch(() => null), skip = THREE ? false : 'three.js is not here';
const at = { x: 0, y: 0, z: 0 };
function make(o = {}) { let t = 0; const camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 900); const place = () => { camera.position.set(0, 2, 4); camera.lookAt(0, 1, -5); camera.updateMatrixWorld(); }; const hero = createHero({ THREE, camera, groundAt: () => 0, now: () => (t += 50), ...o });
  return { camera, hero, run(n, on, who = at, free = { x: -0.4, y: 0 }) { for (let i = 0; i < n; i++) { place(); hero.frame(who, on, free); } } }; }
const far = (c) => Math.hypot(c.position.x, c.position.z);
test('in play the camera is left alone; a panel brings it round, with the skater in the free part', { skip }, () => {
  const h = make(); h.run(5, false); assert.deepEqual(h.camera.position.toArray(), [0, 2, 4]);
  h.run(60, true); const p = new THREE.Vector3(0, 1, 0).project(h.camera); assert.ok(Math.abs(p.x + 0.4) < 0.06, `x ${p.x}`); assert.ok(Math.abs(p.y) < 0.1); assert.ok(far(h.camera) > 4.5);
  h.run(20, false); assert.deepEqual(h.camera.position.toArray(), [0, 2, 4]);
});
test('it stands clear of a car, a person and a wall, and further off for a bus', { skip }, () => {
  const things = [{ x: 2, z: 3.5, r: 1.7 }], h = make({ things: () => things }); h.run(60, true); assert.ok(Math.hypot(h.camera.position.x - 2, h.camera.position.z - 3.5) > 1.7);
  const wall = make({ roofAt: (x) => (x > 1.5 ? 20 : 0) }); wall.run(60, true); assert.ok(wall.camera.position.x < 1.5);
  const bus = make(); bus.run(60, true, { ...at, far: 17, high: 4.2 }); assert.ok(far(bus.camera) > 14);
});
