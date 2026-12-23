/** The feeling of speed: what the camera and the wind streaks do between a standstill and 50 mph. */
import test from 'node:test';
import assert from 'node:assert/strict';

let THREE = null;
for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) {
  try { THREE = await import(p); break; } catch { /* not installed */ }
}
const skip = THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)';
const { createChaseCamera, rushAt, widen, RUSH, RIGS } = await import('../../site/v3/game/render/camera.js');
const { createFx } = await import('../../site/v3/game/render/fx.js');
const MPH = 0.44704, PHONE = 390 / 844;

/** Ride straight at this speed until the view has settled. */
function ride(mph, { aspect = PHONE, kind = 'skater', secs = 8, more = {} } = {}) {
  const camera = new THREE.PerspectiveCamera(60, aspect, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 }), v = mph * MPH;
  const s = { x: 0, y: 0, z: 0, h: 0, vx: v, vz: 0, speed: v, air: 0, state: 0, kind, ...more }, rolls = [];
  for (let i = 0; i < secs * 60; i++) { s.x += s.vx / 60; cam.update(s, 1 / 60); if (i > secs * 30) rolls.push(Math.abs(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).y)); }
  camera.updateMatrixWorld(); const at = (y) => new THREE.Vector3(s.x, y, 0).project(camera);
  return { camera, cam, s, fov: camera.fov, back: s.x - camera.position.x, up: camera.position.y, roll: Math.max(...rolls), height: at(2).y - at(0).y, feet: at(0) };
}

test('rush grows from 1 mph without a jump, and faster the faster you go', () => {
  assert.equal(rushAt(0), 0); assert.equal(rushAt(undefined), 0); assert.equal(rushAt(1 * MPH), 0); assert.ok(rushAt(2 * MPH) > 0);
  assert.ok(Math.abs(rushAt(50 * MPH) - 1) < 0.01);
  let last = 0, step = 0;
  for (let m = 1; m <= 50; m++) { const d = rushAt(m * MPH) - last; assert.ok(d >= step - 1e-9 && d < 0.04, `${m} mph adds ${d}`); step = d; last += d; }
});

test('the lens: a hint at 15 mph, a lot at 30, extreme at 50', { skip }, () => {
  const [stand, slow, mid, fast, hyper] = [0, 5, 15, 30, 50].map((m) => ride(m).fov);
  assert.ok(slow - stand < 2, `5 mph ${slow - stand}`);
  assert.ok(mid - stand > 4 && mid - stand < 9, `15 mph ${mid - stand}`);
  assert.ok(fast - stand > 14 && fast - stand < 20, `30 mph ${fast - stand}`);
  assert.ok(hyper - stand > 26, `50 mph ${hyper - stand}`);
});

test('no screen shape gets a picture wider than 120 degrees or taller than 102', { skip }, () => {
  for (const aspect of [PHONE, 1, 16 / 9, 844 / 390]) {
    const { fov } = ride(74, { aspect, more: { tuck: 1, slide: 0.8, burst: 5 } }), wide = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * aspect) * 180 / Math.PI;
    assert.ok(fov <= RUSH.tall && wide <= RUSH.wide + 0.01, `${aspect}: ${fov} tall, ${wide} wide`);
  }
  assert.equal(widen(60, 0), 60); assert.equal(widen(60, -4), 56);
});

test('the rider stays readable and on screen at every speed', { skip }, () => {
  for (const aspect of [PHONE, 844 / 390]) {
    const still = ride(0, { aspect });
    for (const m of [15, 30, 50, 70]) {
      const r = ride(m, { aspect });
      assert.ok(r.height > still.height * 0.6, `${m} mph: ${r.height} against ${still.height}`);
      assert.ok(Math.abs(r.feet.x) < 0.1 && r.feet.y > -0.9 && r.back > 3 && r.up > 1.5, `${m} mph: feet ${r.feet.y}, back ${r.back}, up ${r.up}`);
    }
  }
});

test('shake is absent when slow, mild at 50 mph, less in the air, and gone when less motion is asked for', { skip }, () => {
  assert.ok(ride(10).roll < 0.0002);
  const r = ride(50).roll; assert.ok(r > 0.003 && r < 0.01, `roll ${r}`);
  assert.ok(ride(50, { more: { air: 1 } }).roll < r / 2);
  const was = globalThis.matchMedia; globalThis.matchMedia = () => ({ matches: true });
  try { assert.ok(ride(50).roll < 1e-9); } finally { if (was) globalThis.matchMedia = was; else delete globalThis.matchMedia; }
});

test('speeding up lets the rider pull ahead, braking brings the camera in', { skip }, () => {
  const change = (from, to) => { const r = ride(from), v = to * MPH; for (let i = 0; i < 40; i++) { r.s.vx = r.s.speed = r.s.vx + (v - r.s.vx) / 20; r.s.x += r.s.vx / 60; r.cam.update(r.s, 1 / 60); } return { back: r.s.x - r.camera.position.x, fov: r.camera.fov }; };
  const calm = ride(20), up = change(12, 20), down = change(32, 20);
  assert.ok(up.back > calm.back + 0.15 && down.back < calm.back - 0.15, `${up.back} ${calm.back} ${down.back}`);
});

test('a held picture does not move, and vehicles keep the plain chase view', { skip }, () => {
  const r = ride(50); r.cam.update(r.s, 0); const q = r.camera.quaternion.clone(); r.cam.update(r.s, 0); assert.ok(q.angleTo(r.camera.quaternion) < 1e-6);
  const car = ride(50, { kind: 'car' }); assert.ok(Math.abs(car.fov - RIGS.chase.fov - 22.35 * 0.45) < 0.1 && car.roll < 1e-9);
});

test('wind streaks: none at 15 mph, a few at 30, all at 50, always ahead and clear of the middle', { skip }, () => {
  const shown = (mph) => {
    const { camera } = ride(mph), scene = new THREE.Scene(), fx = createFx({ THREE, scene, camera }), w = scene.getObjectByName('wind'), p = w.geometry.attributes.position;
    for (let i = 0; i < 120; i++) fx.update({ x: camera.position.x, y: 0, z: 0 }, 1 / 60);
    if (w.visible) for (let i = 0; i < w.geometry.drawRange.count; i++) { assert.ok(p.getX(i) - camera.position.x >= -1e-3, 'ahead'); assert.ok(Math.hypot(p.getY(i) - camera.position.y, p.getZ(i) - camera.position.z) > 2.5, 'clear middle'); }
    const o = w.visible ? w.material.opacity : 0; fx.hide(); assert.equal(w.visible, false); return o;
  };
  const [a, b, c] = [15, 30, 50].map(shown); assert.ok(a === 0 && b > 0.05 && b < 0.25 && c > 0.4, `${a} ${b} ${c}`);
});

test('a push shoves: the rider jumps ahead and the lens opens, harder for a harder push, and it is over before the next one', { skip }, () => {
  /* what a push of this many m/s adds to the view, frame by frame, over the same ride without the foot down */
  const push = (gain, pushes = 1, hz = 60) => {
    const run = (kick) => {
      const r = ride(6), out = []; let v = r.s.speed;
      for (let p = 0; p < pushes; p++) for (let i = 0; i < hz * 2 / 3; i++) { if (i < hz / 5) v += gain * (2 - 2 * (i + 0.5) / (hz / 5)) / (hz / 5); r.s.vx = r.s.speed = v; r.s.x += v / hz; r.s.kick = kick && i < hz / 2 ? 0.5 : 0; r.cam.update(r.s, 1 / hz); out.push([r.s.x - r.camera.position.x, r.camera.fov]); }
      return out;
    };
    const a = run(true), b = run(false); return a.map((q, i) => [q[0] - b[i][0], q[1] - b[i][1]]);
  };
  const peak = (list, k) => Math.max(...list.map((q) => q[k])), hard = push(3.5), soft = push(1.3);
  assert.ok(peak(hard, 0) > 0.3 && peak(hard, 0) < 0.8, `back ${peak(hard, 0)}`); assert.ok(peak(hard, 1) > 2.5 && peak(hard, 1) < 7, `lens ${peak(hard, 1)}`);
  assert.ok(peak(soft, 1) < peak(hard, 1) * 0.6, 'softer');
  assert.ok(Math.abs(peak(push(3.5, 1, 120), 1) - peak(hard, 1)) < 0.6, 'the same on a 120 Hz phone');
  const three = push(2, 3), third = three.length / 3, tops = [0, 1, 2].map((i) => peak(three.slice(i * third, (i + 1) * third), 1));
  assert.ok(tops[2] < tops[0] * 1.15, `pushes do not pile up: ${tops}`);
});
