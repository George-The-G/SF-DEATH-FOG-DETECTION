// The one sky: reading its index, finding the frames of a moment, and the way the air has travelled.   node --test tests_js/test_skydeck.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSky, skyBracket, drift, GAMMA, skyShader } from '../site/v3/skydeck.js';

const T0 = Date.parse('2026-08-08T19:00:00Z'), H = 3600e3;
const fr = (h, wind = [5, 0], o = {}) => ({ t: new Date(T0 + h * H).toISOString(), file: `s_20260808T${String(19 + h).padStart(2, '0')}00_0123abcd.webp`, kind: 'observed', synth: 0, wind, wind_hi: [10, 2], top: 300, base: 80, ...o });
const idx = (frames) => ({ schema: 1, x0: 468100, y0: 4249740, cell_m: 480, n: 288, tau_full: 22, frames });

test('parseSky reads frames; north wind component becomes -z', () => {
  const s = parseSky(idx([fr(0, [3, 4]), fr(1, [3, 4])]));
  assert.equal(s.frames.length, 2);
  assert.deepEqual(s.frames[0].wind, [3, -4]);
  assert.deepEqual([s.frames[1].dx, s.frames[1].dz], [3 * 3600, -4 * 3600]);
});

test('parseSky refuses what it does not know', () => {
  for (const bad of [null, {}, idx([]), { ...idx([fr(0)]), schema: 2 }, idx([fr(1), fr(0)]), idx([fr(0, [1, 0], { file: '../x.webp' })]), idx([fr(0, [1, 0], { t: 'soon' })])]) assert.equal(parseSky(bad), null);
});

test('skyBracket finds the two frames and holds at both ends', () => {
  const { frames } = parseSky(idx([fr(0), fr(1), fr(3)]));
  assert.deepEqual([skyBracket(frames, T0 + 2 * H).i, skyBracket(frames, T0 + 2 * H).mix], [1, .5]);
  assert.equal(skyBracket(frames, T0 - H).a, frames[0]);
  const e = skyBracket(frames, T0 + 9 * H);
  assert.deepEqual([e.a, e.b, e.mix], [frames[2], frames[2], 0]);
});

test('drift is continuous through the frames, also when the wind changes', () => {
  const { frames } = parseSky(idx([fr(0, [2, 0]), fr(1, [8, -3]), fr(2, [1, 6])]));
  const at = (ms) => drift(skyBracket(frames, ms), ms);
  for (const h of [1, 2]) {
    const a = at(T0 + h * H - 1), b = at(T0 + h * H + 1);
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < .1, `jump at frame ${h}`);
  }
  assert.ok(Math.abs(at(T0 + H / 2)[0] - (2 * 1800 + 6 * 1800 * 1800 / 7200)) < 1e-6);
});

test('full coastal fog is as bright as the satellite sees it', () => {
  const tau = 22, r = GAMMA * tau / (1 + GAMMA * tau);
  assert.ok(r > .55 && r < .7);
});

test('beta\'s march counts the high cloud in the distance of a pixel wherever it draws it, the first march is as it was', () => {
  const soft = skyShader('', '', '', '40000.', true), first = skyShader('', '', '', '40000.', false), drawn = (s) => s.split('C += T * aH * LH;').slice(1);
  assert.equal(drawn(soft).length, 2);
  for (const rest of drawn(soft)) assert.match(rest, /^ WD \+= uHiDist \* T \* aH \* [^;]+; T \*= 1\. - aH;/); // before T goes down
  assert.ok(!first.includes('uHiDist'));
});
