/** The fast follow cam and the blur of render/feel.js. Needs three for the camera, like rush.test.mjs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAST, FEEL, FEEL_MOST, feelOf, paceAt } from '../../site/v3/game/render/feel.js';
import { createMe } from '../../site/v3/game/open/me.js';

let THREE = null;
for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) { try { THREE = await import(p); break; } catch { /* not installed */ } }
const skip = THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)';
const { createChaseCamera } = await import('../../site/v3/game/render/camera.js');
const MPH = 0.44704, PHONE = 390 / 844, OFF = Object.fromEntries(Object.keys(FEEL).map((k) => [k, 0]));

/** Ride for a while at this speed, turning at `turn` rad/s, down a street that falls by `fall` m a metre. */
function ride(mph, feel, { aspect = PHONE, turn = 0, fall = 0, secs = 6, view = null, still = null } = {}) {
  const camera = new THREE.PerspectiveCamera(60, aspect, 0.3, 1000), groundAt = (x) => -x * fall, cam = createChaseCamera({ THREE, camera, groundAt }), v = mph * MPH;
  if (feel !== undefined) cam.setFeel(feel); if (view) cam.setView(view);
  const s = { x: 0, y: 0, z: 0, h: 0, vx: v, vz: 0, speed: v, air: 0, state: 0, kind: 'skater' };
  for (let i = 0; i < secs * 60; i++) { s.h += turn / 60; s.vx = Math.cos(s.h) * v; s.vz = Math.sin(s.h) * v; s.x += s.vx / 60; s.z += s.vz / 60; s.y = groundAt(s.x); cam.update(s, 1 / 60); }
  if (still) { cam.setFeel(feel, still); cam.update(s, 0); }
  camera.updateMatrixWorld(); const at = (up) => new THREE.Vector3(s.x, s.y * 1.5 + up, s.z).project(camera), e = camera.matrixWorld.elements;
  return { camera, s, fov: camera.fov, feet: at(0), head: at(1.8), high: camera.position.y - groundAt(camera.position.x) * 1.5, eye: Math.atan2(-e[10], -e[8]), roll: new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).y, rush: camera.userData.rush };
}

test('odd slider values are made good, and kept on the device', () => {
  assert.deepEqual(feelOf(null), FEEL); assert.deepEqual(feelOf({ blur: 9, wind: -1, shake: 'x', bank: NaN }), { ...FEEL, blur: FEEL_MOST, wind: 0 });
  const box = {}, storage = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; } }, me = createMe({ storage });
  me.setFeel('blur', 0.3); me.setFeel('nothing', 1); assert.deepEqual(createMe({ storage }).feel, { ...FEEL, blur: 0.3 }); me.resetFeel(); assert.deepEqual(createMe({ storage }).feel, FEEL);
});
test('pace: a hint at 15 mph, a lot at 30, all of it at 50', () => {
  assert.equal(paceAt(0), 0); assert.ok(Math.abs(paceAt(50 * MPH) - 1) < 0.01); assert.ok(paceAt(15 * MPH) < 0.3 && paceAt(30 * MPH) > 0.5);
});
test('never switched on, the view is the one before', { skip }, () => {
  const a = ride(40, undefined), b = ride(40, null); assert.equal(a.fov, b.fov); assert.equal(a.rush.blur, 0); assert.equal(a.roll < 0.02, true);
});
test('at speed it is lower and wider than before, and the rider stays in the picture', { skip }, () => {
  for (const aspect of [PHONE, 16 / 9]) for (const fall of [0, 0.12]) for (const mph of [30, 50, 65]) {
    const was = ride(mph, null, { aspect, fall }), now = ride(mph, {}, { aspect, fall }), most = ride(mph, Object.fromEntries(Object.keys(FEEL).map((k) => [k, FEEL_MOST])), { aspect, fall });
    assert.ok(now.fov > was.fov + 5 && now.high < was.high + (fall ? 0.1 : -0.4), `${aspect} ${fall} ${mph}: lens ${was.fov} ${now.fov}, high ${was.high} ${now.high}`);
    for (const r of [now, most]) { assert.ok(r.fov <= FAST.tall + 0.01 && r.high > 0.4); assert.ok(r.feet.y > -0.8 && r.head.y < 0.6 && Math.abs(r.feet.x) < 0.2, `${aspect} ${fall} ${mph}: feet ${r.feet.y} head ${r.head.y}`); }
  }
});
test('in a turn it looks ahead and leans in, more with the sliders, and he never leaves the picture', { skip }, () => {
  for (const aspect of [PHONE, 16 / 9]) for (const turn of [0.5, -0.5, 1.2]) {
    const lead = (f) => { const r = ride(35, f, { aspect, turn }); assert.ok(Math.abs(r.feet.x) < 0.75, `${aspect} ${turn}: ${r.feet.x}`); return { see: Math.sin(r.eye - r.s.h) * Math.sign(turn), lean: -r.roll * Math.sign(turn) }; };
    const off = lead(OFF), on = lead({}), more = lead({ ahead: 1.5, bank: 1.5 });
    assert.ok(on.see > off.see + 0.05 && more.see > on.see, `${aspect} ${turn}: ${off.see} ${on.see} ${more.see}`); assert.ok(on.lean > 0.04 && Math.abs(off.lean) < 0.02, `${on.lean} ${off.lean}`);
  }
});
test('all sliders off: no blur, wind, lean, or lens from speed', { skip }, () => {
  const slow = ride(0, OFF), fast = ride(50, OFF); assert.ok(Math.abs(slow.fov - fast.fov) < 0.5); assert.equal(fast.rush.blur, 0); assert.equal(fast.rush.amount, 0); assert.ok(Math.abs(fast.roll) < 1e-6);
});
test('the player\'s own angle and distance still work at speed', { skip }, () => {
  const base = ride(40, {}); assert.ok(ride(40, {}, { view: { tilt: 1 } }).high > base.high + 0.4); assert.ok(ride(40, {}, { view: { tilt: -1 } }).high < base.high);
  assert.ok(ride(40, {}, { view: { reach: 1 } }).head.y - ride(40, {}, { view: { reach: 1 } }).feet.y < base.head.y - base.feet.y);
});
test('a slider moved while standing shows what it does, and time moving on ends that', { skip }, () => {
  const r = ride(0, {}, { still: { v: 18, turn: 0.45 } }); assert.ok(r.rush.pace > 0.7 && Math.hypot(r.rush.vx, r.rush.vz) > 17 && r.fov > 80 && r.roll < -0.03, `${r.rush.pace} ${r.fov} ${r.roll}`);
});
