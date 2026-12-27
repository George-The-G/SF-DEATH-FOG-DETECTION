import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBody, dress } from '../../site/v3/game/skater/player2.js';
import { BTN, EV, STATE } from '../../site/v3/game/core/const.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';

/** Minimal CONTRACTS.md section 4 downhill world (uniform 8% downgrade along +X). */
function downhillWorld(grade = -0.08) {
  const ny = 1 / Math.sqrt(1 + grade * grade);
  const nx = -grade * ny;
  return {
    minute: 0,
    surface(x, z, dx, dz, out) {
      out.y = x * grade;
      out.nx = nx;
      out.ny = ny;
      out.nz = 0;
      out.wet = 0;
      out.onRoad = Math.abs(z) < 8;
      out.edge = 0;
      out.node = 0;
      return out;
    },
    collide(x, z, r, out) {
      out.x = x; out.z = z; out.nx = 0; out.nz = 0; out.hits = 0; out.wedged = false;
      return out;
    },
    nearestRoad(x, z) {
      return { x, z: 0, tx: 1, tz: 0, edge: 0 };
    },
  };
}

test('player2 adapter drives downhill, carves smoothly, jumps/lands, respawns, and updates bio + figure', () => {
  const world = downhillWorld(-0.08);
  const body = createBody(world, 'skater');
  body.place(0, 0, 0, 8);
  assert.equal(body.s.rawSlide, true);
  assert.ok(body.s.bio && body.s.bio.hCom > 0.5);

  const events = [];
  const emit = (type, a, b) => events.push({ type, a, b });

  // 1. Accelerate in tuck for 1s, then carve right smoothly for 1s
  for (let k = 0; k < 60; k++) body.step({ steer: 0, thr: 127, btn: 0 }, {}, emit);
  assert.ok(body.s.speed > 8.5, `tuck should accelerate downhill, got ${body.s.speed}`);
  assert.ok(body.s.tuck > 0.5, `holding W at speed should tuck, got tuck=${body.s.tuck}`);

  for (let k = 0; k < 60; k++) body.step({ steer: 70, thr: 0, btn: 0 }, {}, emit);
  assert.ok(body.s.z > 0.5, `carving right (+steer) should curve toward +Z, got z=${body.s.z}`);

  // 2. Ollie jump & land
  for (let k = 0; k < 12; k++) body.step({ steer: 0, thr: 0, btn: BTN.JUMP }, {}, emit);
  body.step({ steer: 0, thr: 0, btn: 0 }, {}, emit);
  assert.ok(events.some((e) => e.type === EV.JUMP), 'releasing JUMP should emit EV.JUMP');
  let maxAir = 0;
  for (let k = 0; k < 90; k++) {
    body.step({ steer: 0, thr: 0, btn: 0 }, {}, emit);
    maxAir = Math.max(maxAir, body.s.air);
  }
  assert.ok(maxAir > 0.4, `ollie should gain air height, got ${maxAir}`);
  assert.ok(events.some((e) => e.type === EV.LAND), 'landing should emit EV.LAND');

  // 3. dress() unpacking s.figure preserves valid free.hold=1 and body pose solver
  const view = Object.assign({}, body.s);
  dress(view, null);
  assert.equal(view.free.hold, 1, 'packed figure must preserve free.hold=1 after dress()');
  assert.ok(view.bio && view.rawSlide === true, 'view pose preserves sim2 bio and rawSlide');

  // 4. Respawn back to road centerline with valid finite downhill heading
  body.step({ steer: 0, thr: 0, btn: BTN.RESPAWN }, {}, emit);
  assert.ok(events.some((e) => e.type === EV.RESPAWN), 'RESPAWN button should emit EV.RESPAWN');
  assert.ok(Number.isFinite(body.s.x) && Number.isFinite(body.s.h), 'respawn heading and position must be finite');
  assert.ok(Math.abs(body.s.z) < 0.01, `respawn should center on nearestRoad, got z=${body.s.z}`);
});

test('player2 accepts continuous phone thumb.intent() directly and switches hardware presets live', () => {
  const world = downhillWorld(-0.08);
  const body = createBody(world, 'skater');
  body.place(0, 0, 0, 12);

  // Switch between Ryan ZM-1, Adrien AP1, Freeride, Cruiser cleanly
  body.setPreset('adrien_ap1');
  assert.equal(body.sim.board.hw.spec.id, 'adrien_ap1');
  body.setPreset('ryan_zm1');
  assert.equal(body.sim.board.hw.spec.id, 'ryan_zm1');

  // Feed continuous thumb.intent()
  const thumb = createThumb({ rise: true });
  thumb.size(400, 800, 560, 1);
  thumb.down(1, 200, 680, 0);
  thumb.move(1, 310, 610, 100); // crouch right carve
  for (let k = 0; k < 90; k++) {
    const t = 100 + k * 16.6667;
    const intent = thumb.intent(t, body.s.speed);
    body.step({ steer: 0, thr: 0, btn: 0, intent }, {});
  }
  assert.ok(body.s.z > 0.9 && body.s.bio.hCom < 0.65, `continuous thumb intent should carve & crouch, got z=${body.s.z}, hCom=${body.s.bio.hCom}`);
});

test('player2 save/load/hash is bit-exact deterministic across mid-run restore', () => {
  const world = downhillWorld(-0.09);
  const a = createBody(world, 'skater');
  const b = createBody(world, 'skater');
  a.place(0, 0, 0, 10);
  b.place(0, 0, 0, 10);

  const inputs = [];
  for (let k = 0; k < 150; k++) {
    inputs.push({
      steer: k < 40 ? 45 : k < 90 ? -110 : 30,
      thr: k < 30 ? 120 : k < 80 ? 80 : -60,
      btn: k >= 45 && k < 70 ? BTN.SLIDE : 0,
    });
  }
  for (let k = 0; k < 75; k++) a.step(inputs[k], {});
  const snap = a.save();
  const hMid = a.hash();
  b.load(snap);
  assert.equal(b.hash(), hMid, 'hash must match immediately after load()');

  for (let k = 75; k < 150; k++) {
    a.step(inputs[k], {});
    b.step(inputs[k], {});
  }
  assert.equal(a.hash(), b.hash(), 'hash must stay bit-exact after 75 more ticks');
  assert.equal(a.s.x, b.s.x);
  assert.equal(a.s.z, b.s.z);
  assert.equal(a.s.slide, b.s.slide);
});

test('player2 obeys CONTRACTS determinism rules (no banned native Math trig/exp/random)', () => {
  const src = readFileSync('site/v3/game/skater/player2.js', 'utf8');
  assert.equal(/Math\.(sin|cos|tan|atan|atan2|asin|acos|exp|log|pow|random|hypot)\b/.test(src), false);
});
