/* The player's camera (Settings) on the riding view. Needs three, which the page takes from a CDN: without it the test is skipped. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createChaseCamera } from '../../site/v3/game/render/camera.js';

const THREE = await import('three').catch(() => null);

test('the sliders move the riding camera, and at rest it is the camera as it was', { skip: !THREE }, () => {
  const s = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0 };
  const shot = (view) => { const c = new THREE.PerspectiveCamera(), cam = createChaseCamera({ THREE, camera: c }); if (view) cam.setView(view); cam.reset(s); cam.update(s, 1 / 60); return { y: c.position.y, far: Math.hypot(c.position.x, c.position.z), fov: c.fov }; };
  const base = shot();
  assert.deepEqual(shot({ tilt: 0, lens: 0, reach: 0 }), base);
  assert.ok(shot({ tilt: 1 }).y > base.y && shot({ tilt: -1 }).y < base.y);
  assert.ok(shot({ reach: 1 }).far > base.far && shot({ reach: -1 }).far < base.far);
  assert.ok(shot({ lens: 1 }).fov > base.fov && shot({ lens: -1 }).fov < base.fov);
});
