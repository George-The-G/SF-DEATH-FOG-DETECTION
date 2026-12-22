/** People, vehicles and camera in Node, against three.js from THREE_PATH or node_modules. Tests that need it are skipped without it. */
import test from 'node:test';
import assert from 'node:assert/strict';

let THREE = null;
for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) {
  try { THREE = await import(p); break; } catch { /* not installed */ }
}
const skip = THREE ? false : 'three is not installed (set THREE_PATH to three.module.js)';

const { createEntities, poseName, poseTarget, slidePose, FLIPS } = await import('../../site/v3/game/render/entities.js');
const { createChaseCamera } = await import('../../site/v3/game/render/camera.js');
const { STATE, KIND } = await import('../../site/v3/game/core/const.js');
const { drawY } = await import('../../site/v3/game/render/scale.js');

const body = (o = {}) => ({ x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, air: 0, lean: 0, pitch: 0, state: STATE.RIDE, trick: 0, ...o });
const finite = (group) => group.children.every((m) => m.instanceMatrix.array.slice(0, m.count * 16).every(Number.isFinite));

test('pose names follow the state', () => {
  assert.equal(poseName(body({ state: STATE.AIR }), 0), 'air');
  assert.equal(poseName(body({ state: STATE.BAIL }), 0), 'bail');
  assert.equal(poseName(body({ speed: 3 }), 2.9), 'push');
  assert.equal(poseName(body({ speed: 3 }), 3), 'ride');
  assert.equal(poseName(body({ speed: 15 }), 15), 'tuck');
  assert.equal(poseName(body({ state: STATE.STOPPED, gesture: 'palm' }), 0), 'block');
});

test('every pose gives finite numbers', () => {
  const q = new Float32Array(26);
  for (const n of ['ride', 'push', 'tuck', 'air', 'slide', 'manual', 'bail', 'stopped', 'block']) {
    for (const ph of [0, 0.3, 0.8]) assert.ok(poseTarget(q, n, body({ gesture: 'finger', aim: 1 }), ph).every(Number.isFinite), n);
  }
});

test('draw calls do not grow with the crowd, and capacity is respected', { skip }, () => {
  const scene = new THREE.Scene();
  const ents = createEntities({ THREE, scene, groundAt: () => 0, maxSkaters: 40, maxVehicles: 50 });
  const draw = (skaters, cars) => {
    ents.begin();
    for (let i = 0; i < skaters; i++) ents.skater(body({ id: i, x: i, state: i % 7, speed: i, gesture: i % 2 ? 'finger' : 'palm' }));
    for (let i = 0; i < cars; i++) ents.vehicle({ id: i, x: i * 8, y: 1, z: 4, h: 1, speed: 5, braking: i % 2, kind: i % 4, held: false });
    ents.end(1 / 60);
    return ents.stats();
  };
  const one = draw(7, 4), many = draw(40, 200);
  assert.equal(many.drawCalls, one.drawCalls);
  assert.ok(many.drawCalls <= 35, `draw calls ${many.drawCalls}`);
  assert.ok(finite(ents.group));
  for (const m of ents.group.children) assert.ok(m.count <= m.instanceMatrix.count);
  draw(200, 0); assert.equal(ents.stats().skaters, 40);
  draw(0, 0); assert.equal(ents.stats().drawCalls, 0);
  ents.dispose(); assert.equal(scene.children.length, 0);
});

test('a car drawn on a slope sits at its ground height and tips with the hill', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene, groundAt: (x) => x * 0.2 });
  ents.begin(); ents.vehicle({ id: 0, x: 10, y: 2, z: 0, h: 0, kind: KIND.CAR, speed: 0 }); ents.end();
  const paint = ents.group.children.find((m) => m.count && m.geometry.attributes.color);
  const mx = new THREE.Matrix4(), p = new THREE.Vector3(), fwd = new THREE.Vector3(1, 0, 0);
  paint.getMatrixAt(0, mx); p.setFromMatrixPosition(mx); fwd.transformDirection(mx);
  assert.ok(Math.abs(p.y - drawY(2)) < 1e-5);
  assert.ok(Math.abs(fwd.y / Math.hypot(fwd.x, fwd.z) - 0.2 * 1.5) < 1e-3, 'nose follows the drawn slope');
});

test('camera sits behind the direction of travel, above ground, and out of buildings', { skip }, () => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1000);
  const open = createChaseCamera({ THREE, camera, groundAt: () => 0 });
  const s = body({ h: Math.PI / 2, vz: 8, speed: 8 });
  open.update(s, 1 / 60);
  assert.ok(camera.position.z < -5 && Math.abs(camera.position.x) < 0.01 && camera.position.y > 2);
  for (let i = 0; i < 600; i++) { s.z += s.vz / 60; open.update(s, 1 / 60); }
  assert.ok(s.z - camera.position.z > 5 && s.z - camera.position.z < 9, `lag ${s.z - camera.position.z}`);
  // a wall of buildings 3 m behind the rider
  const boxed = createChaseCamera({ THREE, camera, groundAt: () => 0, roofAt: (x, z) => (z < -3 ? 20 : -Infinity) });
  boxed.update(body({ h: Math.PI / 2 }), 1 / 60);
  assert.ok(camera.position.z >= -3.01, `z ${camera.position.z}`);
});

test('camera does not sink into a crest behind the rider, and every mode stays finite', { skip }, () => {
  const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1000);
  const hill = (x) => (x < 0 ? -x * 0.3 : 0);
  const cam = createChaseCamera({ THREE, camera, groundAt: hill });
  const s = body({ vx: 10, speed: 10 });
  for (const mode of ['chase', 'pack', 'film', 'orbit']) {
    cam.setMode(mode); cam.reset(s);
    for (let i = 0; i < 120; i++) cam.update(s, 1 / 60, { others: mode === 'pack' || mode === 'film' ? [body({ x: -12, y: 4 })] : null });
    assert.ok(camera.position.toArray().every(Number.isFinite) && Number.isFinite(camera.fov), mode);
    assert.ok(camera.position.y > drawY(hill(camera.position.x)), mode);
  }
});

test('sim pose fields are used: push stroke, flip progress, numeric gesture', () => {
  assert.equal(poseName(body({ speed: 3, kick: 0.4 }), 2), 'push');
  assert.equal(poseName(body({ speed: 3, kick: 0 }), 2), 'ride');
  assert.equal(poseName(body({ speed: 15, kick: 0, tuck: 0 }), 15), 'ride');
  assert.equal(poseName(body({ state: STATE.STOPPED, gesture: 2 }), 0), 'block');
  const q = poseTarget(new Float32Array(26), 'air', body({ trick: 1, flip: 0.5 }), 0);
  assert.ok(Math.abs(q[21] - Math.PI) < 1e-5, 'half way through a kickflip the board is upside down');
  assert.equal(FLIPS.length, 6);
});

test('the board points along s.yaw, not the direction of travel', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene });
  ents.begin(); ents.skater(body({ id: 1, h: 0, yaw: Math.PI / 2, kick: 0 })); ents.end();
  const deck = ents.group.children.find((m) => m.count);
  const mx = new THREE.Matrix4(), fwd = new THREE.Vector3(1, 0, 0);
  deck.getMatrixAt(0, mx); fwd.transformDirection(mx);
  assert.ok(fwd.z > 0.99, `board axis ${fwd.toArray()}`);
});

test('a drifting car throws smoke and sparks that die away', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene });
  const car = { id: 1, x: 0, y: 0, z: 0, h: 0, yaw: 0.6, slide: 0.6, chargeLvl: 2, speed: 15, kind: KIND.CAR };
  const frame = (p) => { ents.begin(); if (p) ents.vehicle(p); ents.end(1 / 60); return ents.stats().drawCalls; };
  for (let i = 0; i < 10; i++) frame(car);
  const busy = frame(car);
  for (let i = 0; i < 60; i++) frame(null);
  assert.ok(busy > frame({ ...car, slide: 0, chargeLvl: 0 }));
  assert.ok(finite(ents.group));
  assert.equal(poseName(body({ speed: 8, slide: -1 }), 8), 'slide');
});

test('the slide pose drags a hand near the road, uphill, whichever way the board turns', () => {
  for (const slide of [-1.3, -0.8, 0.8, 1.3]) {
    const q = slidePose(new Float32Array(26), slide), yaw = q[6];
    const world = (i) => { // hand position in the board frame
      const [a, up, f] = [q[i], q[i + 1], q[i + 2]];
      return [q[0] + q[3] + a * Math.sin(yaw) + f * Math.cos(yaw), q[1] + q[4] + up, q[2] + q[5] - a * Math.cos(yaw) + f * Math.sin(yaw)];
    };
    const low = [world(13), world(16)].sort((x, y) => x[1] - y[1])[0];
    assert.ok(low[1] < (Math.abs(slide) > 1 ? 0.2 : 0.45), `hand height ${low[1]} at ${slide}`);
    assert.ok(low[0] * -Math.cos(slide) + low[2] * Math.sin(slide) > 0.2, `hand is uphill at ${slide}`);
  }
});

test('a driven body names its kind with a string, and only the used buffer part is sent', { skip }, () => {
  const scene = new THREE.Scene(), ents = createEntities({ THREE, scene });
  const drawn = (kind) => {
    ents.begin(); ents.vehicle({ x: 0, y: 0, z: 0, h: 0, speed: 0, kind }); ents.end();
    return ents.group.children.filter((m) => m.count && m.geometry.attributes.color)[0];
  };
  const geo = (kind) => drawn(kind).geometry;
  assert.equal(geo('bus'), geo(KIND.BUS));
  assert.equal(geo('car'), geo(KIND.CAR));
  assert.notEqual(geo('bus'), geo('car'));
  const mesh = drawn('bus');
  assert.deepEqual(mesh.instanceMatrix.updateRanges, [{ start: 0, count: 16 }]);
  assert.deepEqual(mesh.instanceColor.updateRanges, [{ start: 0, count: 3 }]);
});

test('while blocking, the camera swings part way to the car, keeps the skater in frame, and swings back', { skip }, () => {
  for (const [aspect, aim] of [[16 / 9, Math.PI / 2], [16 / 9, -2.8], [0.5, 1.2]]) {
    const camera = new THREE.PerspectiveCamera(60, aspect, 0.5, 1000), cam = createChaseCamera({ THREE, camera, groundAt: () => 0 });
    const s = body({ state: STATE.STOPPED }), ahead = new THREE.Vector3();
    const run = (n) => { for (let i = 0; i < n; i++) cam.update(s, 1 / 60); camera.updateMatrixWorld(); camera.getWorldDirection(ahead); return Math.atan2(ahead.z, ahead.x); };
    assert.ok(Math.abs(run(60)) < 1e-3);
    s.aim = aim; assert.ok(Math.abs(run(60)) < 1e-3, 'aim alone does nothing');
    s.state = STATE.BLOCKING;
    const turned = run(240);
    assert.ok(turned * aim > 0 && Math.abs(turned) > 0.4 * Math.abs(aim) && Math.abs(turned) < Math.abs(aim), `turned ${turned} for ${aim}`);
    const skater = new THREE.Vector3(0, 1, 0).project(camera);
    assert.ok(Math.abs(skater.x) < 0.3 && Math.abs(skater.y) < 0.8, `skater at ${skater.x}, ${skater.y}`);
    if (Math.abs(aim) < 2) { // a car 15 m along the aim is on screen
      const car = new THREE.Vector3(Math.cos(aim) * 15, 1, Math.sin(aim) * 15).project(camera);
      assert.ok(Math.abs(car.x) < 1 && car.z < 1, `car at ${car.x}`);
    }
    s.state = STATE.STOPPED; s.aim = undefined;
    assert.ok(Math.abs(run(240)) < 0.02);
  }
});
