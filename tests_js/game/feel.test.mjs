/** The fast follow cam and the blur of render/feel.js. Needs three for the camera, like rush.test.mjs. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { FAST, FEEL, FEEL_MOST, LIKED, feelOf, nearing, paceAt, steepAt, timeOf, trouble } from '../../site/v3/game/render/feel.js';
import { STATE } from '../../site/v3/game/core/const.js';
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
    const off = lead(OFF), on = lead({ ahead: 1, bank: 1 }), more = lead({ ahead: 1.5, bank: 1.5 });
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

/** Gain speed evenly from one speed to another (mph, m/s2), with more on top of the pose from `also(t, mph)`; `each(camera, mph, s)` sees every frame. */
function gain(from, to, a, each, { aspect = PHONE, view = null, also = () => null, roofAt = null } = {}) {
  const camera = new THREE.PerspectiveCamera(60, aspect, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0, roofAt }); cam.setFeel({}); if (view) cam.setView(view);
  const s = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: from * MPH, air: 0, state: 0, kind: 'skater' };
  for (let i = -240; s.speed < to * MPH && i < 6000; i++) { if (i > 0) s.speed += a / 60; s.vx = s.speed; s.x += s.vx / 60; Object.assign(s, also(i / 60, s.speed / MPH)); cam.update(s, 1 / 60); if (i > 0) { camera.updateMatrixWorld(); each(camera, s.speed / MPH, s); } }
}
test('it grows evenly with speed: no mph feels like a boost', { skip }, () => {
  for (const aspect of [PHONE, 16 / 9]) for (const a of [0.3, 0.6, 1]) {
    const lens = [], back = [], pace = []; gain(12, 62, a, (c, mph, s) => { const m = Math.floor(mph); lens[m] ??= c.fov; back[m] ??= s.x - c.position.x; pace[m] ??= c.userData.rush.pace; }, { aspect });
    for (const [name, list, most] of [['lens', lens, 1.6], ['distance', back, 0.16], ['blur', pace, 0.03]]) for (let m = 15; m < 60; m++) {
      const step = list[m + 1] - list[m], next = list[m + 2] - list[m + 1] || step; assert.ok(Math.abs(step) < most, `${name} at ${m} mph, ${aspect} ${a}: ${step}`); if (m < 59) assert.ok(Math.abs(next - step) < most / 4, `${name} turns at ${m} mph, ${aspect} ${a}: ${step} ${next}`);
    }
  }
  for (let x = 0; x < 2; x += 0.01) assert.ok(nearing(x + 0.01) >= nearing(x) && nearing(x) < 1);
});
test('only a very steep street gives a rush, coming and going softly', { skip }, () => {
  assert.equal(steepAt(1), 0); assert.equal(steepAt(3), 1); const at = (a) => { let most = 0, was = null, jump = 0; gain(25, 45, a, (c) => { const more = c.userData.rush.pace - paceAt(Math.hypot(c.userData.rush.vx)); if (was !== null) jump = Math.max(jump, more - was); was = more; most = Math.max(most, more); }); return [most, jump]; };
  assert.ok(at(0.8)[0] < 0.001); const [most, jump] = at(3); assert.ok(most > 0.2 && jump < 0.01, `${most} ${jump}`);
});
test('the lens stays out of the rider, however near the player has it, in a slide, slowing down, and with a wall behind', { skip }, () => {
  for (const aspect of [PHONE, 16 / 9]) for (const tilt of [-1, 0, 1]) for (const roofAt of [null, (x) => (x < wall - 0.9 ? 30 : -Infinity)]) {
    let least = 9, most = 0; let was = null; gain(24, 42, 1, (c, mph, s) => { wall = s.x; least = Math.min(least, Math.hypot(c.position.x - s.x, c.position.y - 0.8, c.position.z - s.z)); if (was !== null) most = Math.max(most, Math.abs(c.position.y - was)); was = c.position.y; }, { aspect, view: { lens: 1, reach: -1, tilt }, roofAt, also: (t) => ({ slide: t > 2 && t < 6 ? Math.min(1.3, (t - 2) * 4) : 0 }) });
    assert.ok(least >= FAST.touch - FAST.inSlide - 0.01, `${aspect} ${tilt} ${!!roofAt}: ${least}`); if (!roofAt) assert.ok(most < 0.07, `it jumps ${most}`);
  }
});
test('Slide zoom: he comes closer in a slide, more with the slider, and not at all with it off', { skip }, () => {
  for (const aspect of [PHONE, 16 / 9]) for (const reach of [-1, 0]) { const far = (slide, sliding) => { const camera = new THREE.PerspectiveCamera(60, aspect, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 }), s = { x: 0, y: 0, z: 0, h: 0, vx: 17, vz: 0, speed: 17, air: 0, state: 0, kind: 'skater', slide: sliding }; cam.setFeel({ slide }); cam.setView({ lens: 1, reach }); for (let i = 0; i < 300; i++) { s.x += 17 / 60; cam.update(s, 1 / 60); } return s.x - camera.position.x; };
    assert.ok(far(1, 1) < far(1, 0) - 0.25 && far(1.5, 1) < far(1, 1) - 0.05 && Math.abs(far(0, 1) - far(0, 0)) < 0.06, `${aspect} ${reach}: ${far(1, 0)} ${far(0, 1)} ${far(1, 1)} ${far(1.5, 1)}`); }
});
let wall = 0;
test('everybody starts with George\'s camera; who had set one keeps it, the page without the fast view does not change, and Reset goes back', () => {
  const box = {}, storage = { getItem: (k) => box[k] ?? null, setItem: (k, v) => { box[k] = v; } }; let me = createMe({ storage, fast: true }); assert.deepEqual(me.view, LIKED); assert.deepEqual(me.feel, FEEL);
  me.setView('tilt', 0.3); assert.equal(createMe({ storage, fast: true }).view.tilt, 0.3); const plain = createMe({ storage }); assert.deepEqual(plain.view, { tilt: 0, lens: 0, reach: 0 }); plain.save(); me = createMe({ storage, fast: true }); assert.equal(me.view.tilt, 0.3); me.resetView(); assert.deepEqual(me.view, LIKED);
  box['deathfog.me'] = JSON.stringify({ v: 1, view: { tilt: 0.5, lens: 0, reach: 1 } }); assert.deepEqual(createMe({ storage, fast: true }).view, { tilt: 0.5, lens: 0, reach: 1 });
});
test('in a bus or a car the view everybody starts with is the ordinary one, and one the player set is as he set it', { skip }, () => {
  const at = (view, feel, kind = 'bus') => { const camera = new THREE.PerspectiveCamera(60, PHONE, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 }), s = { x: 0, y: 0, z: 0, h: 0, vx: 9, vz: 0, speed: 9, air: 0, state: 0, kind }; if (feel) cam.setFeel({}); cam.setView(view); for (let i = 0; i < 200; i++) { s.x += 9 / 60; cam.update(s, 1 / 60); } return [...camera.position.toArray(), camera.fov].map((v) => +v.toFixed(6)); };
  for (const kind of ['bus', 'car']) { assert.deepEqual(at(LIKED, true, kind), at({}, false, kind)); for (const own of [{ tilt: 0.2, lens: 0, reach: 0 }, { tilt: 0, lens: 0, reach: 0 }, { tilt: -0.4, lens: 0.5, reach: 1 }]) assert.deepEqual(at(own, true, kind), at(own, false, kind)); assert.deepEqual(at({ ...LIKED, tilt: 0.5 }, true, kind), at({ tilt: 0.5 }, false, kind)); }
});
test('the picture shakes for grip, slides, balance and rough road, and never for speed', { skip }, () => {
  const jolts = (more, feel = { shake: 1 }) => { const camera = new THREE.PerspectiveCamera(60, PHONE, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 }), s = { x: 0, y: 0, z: 0, h: 0, vx: 24, vz: 0, speed: 24, air: 0, state: 0, kind: 'skater', ...more }, q = new THREE.Quaternion(); let sum = 0; cam.setFeel(feel); for (let i = 0; i < 360; i++) { s.x += 24 / 60; cam.update(s, 1 / 60); if (i > 240) sum += q.angleTo(camera.quaternion); q.copy(camera.quaternion); } return sum / 119; };
  assert.ok(jolts({}) < 1e-6, `${jolts({})}`); for (const [k, more] of Object.entries({ grip: { near: 1 }, balance: { wobble: 1 }, rough: { rough: 1 } })) { const a = jolts(more); assert.ok(a > 5e-4 && a < 0.03, `${k} ${a}`); assert.ok(jolts(more, { shake: 0.5 }) < 0.6 * a && jolts(more, { shake: 0 }) < 1e-6 && jolts({ ...more, air: 1 }) < (k === 'balance' ? 1 : 1e-6), k); }
  assert.ok(jolts({ near: 0.3 }) < 0.2 * jolts({ near: 1 })); assert.equal(trouble({ speed: 10, rough: undefined, near: undefined }).rough, 0);
});
test('looking ahead: the road begins it, his lean into the bend brings the rest, and leaning on a straight does next to nothing', { skip }, () => {
  const eye = (road, carve, ahead = 0.5) => { const camera = new THREE.PerspectiveCamera(60, PHONE, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0, bendAt: () => road }), s = { x: 0, y: 0, z: 0, h: 0, vx: 12, vz: 0, speed: 12, air: 0, state: 0, kind: 'skater', carve }; cam.setFeel({ ahead }); for (let i = 0; i < 240; i++) { s.x += 12 / 60; cam.update(s, 1 / 60); } camera.updateMatrixWorld(); return cam.eye; };
  const hairpin = { sharp: 1, turn: 2.5, bear: 0.9 }, mild = { sharp: 0.15, turn: 0.6, bear: 0.25 }, straight = { sharp: 0, turn: 0.02, bear: 0 };
  assert.ok(Math.abs(eye(straight, 1)) < 0.01 && Math.abs(eye(straight, -1)) < 0.01); assert.ok(eye(hairpin, 0) > 0.12 && eye(hairpin, 0.6) > eye(hairpin, 0) + 0.08, `${eye(hairpin, 0)} ${eye(hairpin, 0.6)}`);
  assert.ok(eye(mild, 0.6) > 2 * eye(mild, 0) && eye(mild, 0.6) < eye(hairpin, 0.6)); assert.ok(Math.abs(eye(hairpin, -0.6) - eye(hairpin, 0)) < 1e-6, 'leaning away takes nothing and adds nothing');
  assert.ok(Math.abs(eye(hairpin, 1, 0)) < 1e-6 && eye(hairpin, 1, 1) > eye(hairpin, 1)); assert.ok(eye({ ...hairpin, turn: -2.5, bear: -0.9 }, -0.6) < -0.2);
});
/** A skater at 12 m/s whose carve (-1 to 1) is `carve(t)`; the board comes round a moment after the lean. `each(t, eye, heading)` sees every frame. */
function carveRide(carve, seconds, each, ahead = 0.5) { // with the preview on
  const camera = new THREE.PerspectiveCamera(60, PHONE, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 }), s = { x: 0, y: 0, z: 0, h: 0, vx: 12, vz: 0, speed: 12, air: 0, state: 0, kind: 'skater', carve: 0 }; let rate = 0; cam.setFeel({ ahead }); cam.setFollow(true);
  for (let i = -240; i < seconds * 60; i++) { const t = i / 60; s.carve = t < 0 ? 0 : carve(t); rate += (s.carve * 0.6 - rate) * (1 - Math.exp(-5 / 60)); s.h += rate / 60; s.vx = Math.cos(s.h) * 12; s.vz = Math.sin(s.h) * 12; s.x += s.vx / 60; s.z += s.vz / 60; cam.update(s, 1 / 60); if (i >= 0) { camera.updateMatrixWorld(); each(t, Math.atan2(Math.sin(cam.eye - s.h), Math.cos(cam.eye - s.h))); } }
}
test('looking ahead follows his turn: nothing before he turns, into it as he holds it, more the harder he leans, and little for weaving', { skip }, () => {
  const held = (c, ahead) => { let early = 0, late = 0; carveRide((t) => (t < 2 ? 0 : c), 5, (t, eye) => { if (t < 2) early = Math.max(early, Math.abs(eye)); else late = eye; }, ahead); return [early, late]; };
  const [before, hard] = held(0.8), [, soft] = held(0.3), [, left] = held(-0.8);
  assert.ok(before < 1e-6, `${before}`); assert.ok(hard > 0.15 && soft > 0.02 && soft < 0.7 * hard && Math.abs(left + hard) < 0.02, `${soft} ${hard} ${left}`);
  assert.ok(Math.abs(held(0.8, 0)[1]) < hard - 0.1 && held(0.8, 1)[1] > hard);
  let weave = 0; carveRide((t) => 0.6 * Math.sin((t * 2 * Math.PI) / 1.6), 8, (t, eye) => { if (t > 2) weave = Math.max(weave, Math.abs(eye)); }); assert.ok(weave < 0.5 * hard, `${weave} against ${hard}`);
});
test('stepping off the board and on again in a turn does not jerk the picture', { skip }, () => {
  for (const aspect of [PHONE, 16 / 9]) for (const [turn, v] of [[0.6, 5], [0.9, 5], [-0.9, 5]]) {
    const worst = (steps, feel = {}) => { const camera = new THREE.PerspectiveCamera(60, aspect, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 }), s = { x: 0, y: 0, z: 0, h: 0, air: 0, state: 0, kind: 'skater', speed: v }, was = new THREE.Quaternion(); let most = 0; cam.setFeel(feel && { shake: 0, ...feel }); cam.setView(LIKED);
      for (let i = 0; i < 720; i++) { s.afoot = steps && i >= 300 && i < 480; s.h += turn / 60; s.vx = Math.cos(s.h) * v; s.vz = Math.sin(s.h) * v; s.x += s.vx / 60; s.z += s.vz / 60; cam.update(s, 1 / 60); if (i > 240) most = Math.max(most, was.angleTo(camera.quaternion) * 180 / Math.PI); was.copy(camera.quaternion); } return most; };
    assert.ok(worst(true) < worst(false) + 2, `${aspect} ${turn}: ${worst(true)} against ${worst(false)}`);
  }
});
test('the fast view goes down with his head in a tuck and up as he stands, not with each bob, not in a fall, and the plain view ignores it', { skip }, () => {
  const height = (more, feel = {}, follow = true) => { const camera = new THREE.PerspectiveCamera(60, PHONE, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 }), s = { x: 0, y: 0, z: 0, h: 0, vx: 14, vz: 0, speed: 14, air: 0, state: 0, kind: 'skater' }; if (feel) cam.setFeel(feel); cam.setFollow(follow); for (let i = 0; i < 360; i++) { s.x += 14 / 60; Object.assign(s, more(i)); cam.update(s, 1 / 60); } return camera.position.y; };
  const at = (head, o) => height(() => ({ head, ...o })), easy = at(FAST.head.usual), tuck = at(0.67), stand = at(1.63);
  assert.ok(easy - tuck > 0.25 && easy - tuck < 0.5 && stand - easy > 0.12 && stand - easy < 0.3, `${tuck} ${easy} ${stand}`);
  assert.ok(Math.abs(at(0.2, { state: STATE.BAIL }) - easy) < 0.01 && Math.abs(height((i) => ({ head: FAST.head.usual + 0.1 * Math.sin(i / 2) })) - easy) < 0.03);
  /* pushing every 1.2 s: the head dips and rises with each stride, and the camera stays where it was; a tuck after the pushes is still followed */
  const stride = (i) => (i % 72 < 36 ? { feetOff: true, head: 0.9 + 0.5 * Math.sin((i % 72) / 6) } : { feetOff: false, head: FAST.head.usual });
  const swing = (() => { const camera = new THREE.PerspectiveCamera(60, PHONE, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 }), s = { x: 0, y: 0, z: 0, h: 0, vx: 10, vz: 0, speed: 10, air: 0, state: 0, kind: 'skater' }; cam.setFeel({}); cam.setFollow(true); let low = 1e9, high = -1e9; for (let i = 0; i < 720; i++) { s.x += 10 / 60; Object.assign(s, stride(i)); cam.update(s, 1 / 60); if (i > 360) { low = Math.min(low, camera.position.y); high = Math.max(high, camera.position.y); } } return high - low; })();
  assert.ok(swing < 0.02, `bobs ${swing}`);
  assert.ok(easy - height((i) => (i < 180 ? stride(i) : { feetOff: false, head: 0.67 })) > 0.25, 'the tuck after pushing');
  assert.equal(height(() => ({ head: 0.67 }), null), height(() => ({}), null));
  assert.equal(height(() => ({ head: 0.67 }), {}, false), height(() => ({}), {}, false), 'with the preview off the head is not asked');
});
test('the new camera takes as long over a turn as its timing slider says, and the view with the preview off does not read it', { skip }, () => {
  assert.ok(timeOf(0) === 0.5 && timeOf(0.5) === 1 && timeOf(1) === 2);
  const eyeAt = (turnTime, follow = true) => { const camera = new THREE.PerspectiveCamera(60, PHONE, 0.3, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 }), s = { x: 0, y: 0, z: 0, h: 0, vx: 12, vz: 0, speed: 12, air: 0, state: 0, kind: 'skater', carve: 0.8 }; cam.setFeel({ turnTime }); cam.setFollow(follow); for (let i = 0; i < 60; i++) { s.h += 0.5 / 60; s.vx = Math.cos(s.h) * 12; s.vz = Math.sin(s.h) * 12; s.x += s.vx / 60; s.z += s.vz / 60; cam.update(s, 1 / 60); } camera.updateMatrixWorld(); return Math.atan2(Math.sin(cam.eye - s.h), Math.cos(cam.eye - s.h)); };
  assert.ok(eyeAt(0.5) > eyeAt(1) + 0.02 && eyeAt(1) > eyeAt(1.5) + 0.02, `${eyeAt(0.5)} ${eyeAt(1)} ${eyeAt(1.5)}`); assert.equal(eyeAt(0, false), eyeAt(1.5, false));
});
