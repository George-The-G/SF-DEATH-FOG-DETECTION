// Fog that runs over the hills: the clouds' shader with and without it, and when it works at all.   node --test tests_js/test_spill.mjs   (THREE_PATH=<three.module.js> for the second half)
import test from 'node:test';
import assert from 'node:assert/strict';
import { skyShader } from '../site/v3/skydeck.js';
import { createSpill, SPILL, SPILL_MARCH } from '../site/v3/clouds/spill.js';

const sky = (spill) => skyShader('', '', '', '1.0', true, null, spill);
test('the clouds read the fog on the hills only when it is asked for', () => {
  const without = sky(null), with_ = sky({ fun: SPILL_MARCH });
  assert.doesNotMatch(without, /uSpA|bAt|spK/);
  for (const w of ['uSpA', 'spK > 0. ? p.y', 'sheetAt(z, hw, pn)', 'max(zt - bAt, 12.)', 'bAt + (d.a - bAt)', '70. * (1. - smoothstep(0., .015, d.r))']) assert.ok(with_.includes(w), `a replacement found nothing: ${w}`); // laid() swaps pieces of text, so a changed march must show here
  assert.equal(with_.match(/vec4 deckAt\(/g).length, 1);
});

let T3 = null; for (const p of [process.env.THREE_PATH, 'three'].filter(Boolean)) try { T3 = await import(p); break; } catch { /* not installed */ }
const make = (base, landAt = () => 300) => {
  const drawn = [], U = { uBaseM: { value: base }, uKey: { value: null } }, version = { v: 1 };
  const s = createSpill({ THREE: T3, quad: () => ({}), ortho: {}, U, deck: { on: true }, deckFn: '', landAt, landVersion: () => version.v });
  return { s, U, drawn, version, r: { setRenderTarget: (t) => drawn.push(t), render() {} } };
};
const skip = !T3 && 'three is not installed (set THREE_PATH)';
test('clouds above every hill cost nothing', { skip }, () => {
  const { s, U, drawn, r } = make(900); assert.equal(s.frame(r, { x: 0, z: 0 }, 0, [5, 0]), false); assert.equal(drawn.length, 0); assert.equal(U.uSpOn.value, 0);
});
test('low clouds: it warms up over some pictures, grows in gradually, then steps at its own pace', { skip }, () => {
  const { s, U, drawn, r } = make(100); let now = 0, was = 0, most = 0;
  for (let k = 0; k < 200; k++, now += 16) { assert.equal(s.frame(r, { x: 0, z: 0 }, now, [5, 0]), true); most = Math.max(most, U.uSpOn.value - was); was = U.uSpOn.value; }
  assert.equal(U.uSpOn.value, 1); assert.ok(most <= .0201, 'no jump'); drawn.length = 0;
  for (let k = 0; k < 60; k++, now += 16) s.frame(r, { x: 0, z: 0 }, now, [5, 0]);
  assert.ok(drawn.length <= 6, `${drawn.length} passes a second`); // about two steps and two pictures of them
  s.show(false); drawn.length = 0; assert.equal(s.frame(r, { x: 0, z: 0 }, now, [5, 0]), false); assert.equal(drawn.length + U.uSpOn.value, 0);
});
test('the window follows in jumps and asks only for the land it does not have', { skip }, () => {
  let asked = 0; const { s, U, version, r } = make(100, (x) => { asked++; return x > 1e5 ? NaN : 300; }); s.frame(r, { x: 0, z: 0 }, 0, [5, 0]); assert.equal(asked, SPILL.n ** 2);
  asked = 0; s.frame(r, { x: SPILL.cell * (SPILL.jump - 2), z: 0 }, 16, [5, 0]); assert.equal(asked, 0);
  s.frame(r, { x: SPILL.cell * (SPILL.jump + 4), z: 0 }, 32, [5, 0]); assert.equal(asked, (SPILL.jump + 4) * SPILL.n); assert.equal(U.uSpR.value.x, (SPILL.jump + 4 - SPILL.n / 2) * SPILL.cell);
  asked = 0; version.v = 2; s.frame(r, { x: SPILL.cell * (SPILL.jump + 4), z: 0 }, 48, [5, 0]); assert.equal(asked, SPILL.n ** 2, 'more land has come');
});
