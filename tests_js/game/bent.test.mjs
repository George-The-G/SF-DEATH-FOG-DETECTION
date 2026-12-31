/** The deck he sees bend (render/bent.js) does what the ride says, and only on boards that have something to show. */
import test from 'node:test';
import assert from 'node:assert/strict';
const { hangs, woodOf, upAt } = await import('../../site/v3/game/render/bent.js');
const { createCompare } = await import('../../site/v3/animations/compare.js');
const { J } = await import('../../site/v3/game/render/rig.js');

const ride = (set, more = {}) => { const C = createCompare({ alone: true }); C.load({ id: 'x', ride: 'carves', wide: 90, every: 2.2, steep: 0.1, sides: [{ name: 'a', set }], shape: 'none', ...more }); C.step(0); return C; };

test('the beam: 1 m down under both feet, further between them, nothing at the trucks, up past them', () => {
  const L = 0.72, a = 0.12; assert.ok(Math.abs(hangs(L / 2 - a, L, a) - 1) < 1e-9); assert.ok(Math.abs(hangs(L / 2, L, a)) < 1e-9); assert.ok(hangs(0, L, a) > 1.5); assert.ok(hangs(L / 2 + 0.05, L, a) < 0);
  for (const x of [0.1, L / 2]) assert.ok(Math.abs(hangs(x + 1e-6, L, a) - hangs(x - 1e-6, L, a)) < 1e-4, 'no step');
});

test('the drawn deck meets the road when the ride says so, and its middle hangs as far as the spring does', () => {
  const C = ride({ 'deck.flex': 60, 'deck.flush': 8, 'deck.micro': 8, 'deck.footF': 4, 'deck.footR': 4 }, { lb: 270, every: 2.6 }), q = C.riders[0]; let least = 9, off = 0;
  for (let i = 0; i < 720; i++) { C.step(1 / 60); if (q.body.s.speed < 0.5) break; const s = q.body.s, hw = q.body.sim.hw.ride, room = hw.room(0) - hw.spring.over * q.body.sim.bio.flex.z, drawn = 0.087 + upAt(s.wood, s.bent, 0); least = Math.min(least, room); off = Math.max(off, Math.abs(drawn - room * s.wood.scale)); }
  assert.ok(least < 0.01, `least room ${least}`); assert.ok(off < 0.004, `the picture is ${off} m off`);
});

test('a straight, stiff board and a ready-made one are drawn as before', () => {
  assert.equal(ride({ 'deck.flex': 0, 'deck.micro': 0, 'deck.flush': 0 }).riders[0].body.s.wood, null);
  const C = ride({}), b = C.riders[0].body; b.setPreset('freeride', null); b.step({ steer: 0, thr: 0, btn: 0 }, {}, () => {}); assert.equal(b.s.wood, null); assert.equal(b.s.bent, 0);
});

test('his shoes stay on the bent deck', () => {
  const C = ride({ 'deck.flex': 40, 'deck.rocker': -14 }), q = C.riders[0], own = () => { const s = q.pose, j = s.ownBody.joints; return j; }; let worst = 0;
  for (let i = 0; i < 600; i++) { C.step(1 / 60); const j = own(); if (!j || i < 60 || Math.abs(q.body.s.tilt) > 0.03) continue; for (const t of [J.TOEN, J.TOET]) worst = Math.max(worst, Math.abs(j[t * 3 + 1] - (0.115 + 0.03 + upAt(q.body.s.wood, q.body.s.bent, j[t * 3])))); }
  assert.ok(worst > 0 && worst < 0.012, `a sole is ${worst} m off the wood`);
});

const three = process.env.THREE_PATH;
test('back in time the copies of him share one deck: cut once a picture at most, no buffers thrown away', { skip: three ? false : 'needs THREE_PATH' }, async () => {
  const THREE = await import(three), { createEchoes } = await import('../../site/v3/game/render/echoes.js');
  const C = ride({ 'deck.flex': 40, 'deck.rocker': -14 }), q = C.riders[0], G = THREE.BufferGeometry.prototype, was = [G.dispose, G.computeVertexNormals]; let gone = 0, cuts = 0, most = 0, copies = 0;
  const E = createEchoes({ THREE, scene: new THREE.Scene(), groundAt: () => 0 });
  try {
    for (let i = 0; i < 200; i++) {
      C.step(1 / 60); const p = { ...q.body.s, id: 'me', kit: q.kit, pitch: 0 }; if (i === 60) { gone = 0; G.dispose = function () { gone++; return was[0].call(this); }; G.computeVertexNormals = function () { cuts++; return was[1].call(this); }; }
      cuts = 0; E.begin(); E.aura(p, 'me', 1 / 60, {}); E.end(1 / 60); if (i >= 60) { most = Math.max(most, cuts); copies += cuts; }
    }
  } finally { [G.dispose, G.computeVertexNormals] = was; E.dispose(); }
  assert.ok(copies > 0, 'the deck moved'); assert.ok(most <= 2, `${most} cuts in one picture, wood and grip make 2`); assert.equal(gone, 0);
});
