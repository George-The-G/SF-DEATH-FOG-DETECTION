import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createInputState, BTN, MAX, KEY_STEER_STEP } from '../../site/v3/game/ui/input.js';
import { formatTime, recordBest } from '../../site/v3/game/ui/menu.js';

const pad = (axes = [0, 0], down = {}) => ({ axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: (down[i] || 0) > 0.5, value: down[i] || 0 })) });
const ints = (i) => [i.steer, i.thr, i.btn].every(Number.isInteger) && Math.abs(i.steer) <= MAX && Math.abs(i.thr) <= MAX;

test('idle input is all zero', () => {
  assert.deepEqual(createInputState().read(), { steer: 0, thr: 0, btn: 0 });
});

test('keys: throttle is immediate, steering ramps and resets', () => {
  const s = createInputState();
  assert.equal(s.key('KeyW', true), true);
  assert.equal(s.key('KeyQ', true), false);
  s.key('ArrowRight', true);
  assert.deepEqual(s.read(), { steer: KEY_STEER_STEP, thr: MAX, btn: 0 });
  for (let i = 0; i < 20; i++) s.read();
  const held = s.read().steer; assert.ok(held > 100 && held < MAX, 'a key alone carves as hard as the wheels hold'); s.key('Space', true); s.read(); s.read(); assert.equal(s.read().steer, MAX, 'and with SLIDE all the way'); s.key('Space', false); s.read();
  s.key('ArrowRight', false); s.key('ArrowLeft', true);
  assert.equal(s.read().steer, -KEY_STEER_STEP);
  s.key('ArrowLeft', false); s.key('KeyW', false); s.key('KeyS', true);
  assert.deepEqual(s.read(), { steer: 0, thr: -MAX, btn: 0 });
});

test('a tap shorter than a tick is reported exactly once', () => {
  const s = createInputState();
  s.key('KeyJ', true); s.key('KeyJ', false);
  s.button(BTN.GRAB, 7, true); s.button(0, 7, false);
  assert.equal(s.read().btn, BTN.JUMP | BTN.GRAB);
  assert.equal(s.read().btn, 0);
});

test('a button stays held while any source holds it', () => {
  const s = createInputState();
  s.key('ShiftLeft', true); s.key('ShiftRight', true); s.key('ShiftLeft', false);
  assert.equal(s.read().btn, BTN.BOOST);
  s.button(BTN.SLIDE, 1, true); s.button(BTN.SLIDE, 2, true); s.button(0, 1, false);
  s.read();
  assert.equal(s.read().btn, BTN.BOOST | BTN.SLIDE);
});

test('touch stick is scaled to integers and clamped', () => {
  const s = createInputState();
  s.stick(-3, 0.5);
  const i = s.read();
  assert.deepEqual([i.steer, i.thr], [-MAX, 64]);
  assert.ok(ints(i));
  s.stick(NaN, undefined);
  assert.deepEqual(s.read(), { steer: 0, thr: 0, btn: 0 });
});

test('gamepad: dead zone, triggers, buttons and Start edge', () => {
  const s = createInputState();
  s.gamepad(pad([0.1, -0.1]));
  assert.deepEqual(s.read(), { steer: 0, thr: 0, btn: 0 });
  s.gamepad(pad([1, 0], { 6: 1, 1: 1 }));
  assert.deepEqual(s.read(), { steer: MAX, thr: -MAX, btn: BTN.JUMP });
  assert.equal(s.gamepad(pad([0, 0], { 9: 1 })), true);
  assert.equal(s.gamepad(pad([0, 0], { 9: 1 })), false);
  s.gamepad(null);
  assert.deepEqual(s.read(), { steer: 0, thr: 0, btn: 0 });
});

test('a pad button held through reset is ignored until released', () => {
  const s = createInputState();
  s.gamepad(pad([0, 0], { 1: 1 })); s.reset();
  s.gamepad(pad([0, 0], { 1: 1 }));
  assert.equal(s.read().btn, 0);
  s.gamepad(pad()); s.gamepad(pad([0, 0], { 1: 1 }));
  assert.equal(s.read().btn, BTN.JUMP);
});

test('reset drops everything held', () => {
  const s = createInputState();
  s.key('KeyD', true); s.key('Space', true); s.stick(1, 1); s.button(BTN.TRICK, 1, true);
  s.reset();
  assert.deepEqual(s.read(), { steer: 0, thr: 0, btn: 0 });
});

test('time format', () => {
  assert.equal(formatTime(0), '0:00.00');
  assert.equal(formatTime(83456), '1:23.45');
});

test('best score and time are kept, and missing storage is fine', () => {
  const m = new Map(), store = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  assert.equal(recordBest(store, 'k', { score: 100, timeMs: 5000 }).newScore, true);
  const b = recordBest(store, 'k', { score: 50, timeMs: 4000 });
  assert.deepEqual(b, { score: 100, timeMs: 4000, newScore: false, newTime: true });
  assert.equal(recordBest(store, 'k', { score: 0 }).timeMs, 4000);
  assert.equal(recordBest(store, 'k', { score: 0, timeMs: 100, failed: true }).timeMs, 4000);
  assert.equal(recordBest(null, 'k', { score: 7 }).score, 7);
});

test('audio and HUD load without a browser and audio stays silent', async () => {
  const { createAudio } = await import('../../site/v3/game/audio/audio.js');
  const a = createAudio({ win: {} });
  a.unlock(); a.update({ speed: 10, state: 0 }); a.event('land', 4); a.event('nothing'); a.suspend(); a.destroy();
  assert.equal(a.muted(), false);
});

test('drift is SLIDE on Space, pad A and pad RB', () => {
  const s = createInputState();
  s.key('Space', true);
  assert.equal(s.read().btn, BTN.SLIDE);
  s.reset();
  for (const i of [0, 5]) { s.gamepad(pad([0, 0], { [i]: 1 })); assert.equal(s.read().btn, BTN.SLIDE); s.gamepad(pad()); }
});

const constUrl = new URL('../../site/v3/game/core/const.js', import.meta.url);
test('BTN matches core/const.js', { skip: !existsSync(constUrl) && 'core/const.js not merged yet' }, async () => {
  assert.deepEqual({ ...(await import(constUrl.href)).BTN }, BTN);
});

test('audio resumes from any stopped state, such as the iOS "interrupted"', async () => {
  const { createAudio } = await import('../../site/v3/game/audio/audio.js');
  let resumed = 0;
  const node = () => new Proxy({ gain: { value: 0 }, frequency: { value: 0 }, Q: {}, connect() {}, start() {} }, {});
  class Ctx {
    state = 'interrupted'; sampleRate = 10; destination = {};
    createDynamicsCompressor = node; createGain = node; createBiquadFilter = node; createBufferSource = node;
    createBuffer = () => ({ getChannelData: () => new Float32Array(20) });
    resume() { resumed++; return Promise.resolve(); }
  }
  createAudio({ win: { AudioContext: Ctx } }).unlock();
  assert.equal(resumed, 1);
});

test('music setting is kept, and the count-in beeps once per digit', async () => {
  const { createAudio } = await import('../../site/v3/game/audio/audio.js');
  const store = new Map(), localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  const beeps = [];
  const param = () => ({ value: 0, setValueAtTime() {}, setTargetAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const node = () => ({ gain: param(), frequency: param(), pan: param(), Q: param(), connect() {}, disconnect() {}, start() {}, stop() {} });
  class Ctx {
    state = 'running'; sampleRate = 10; destination = {}; currentTime = 0;
    createDynamicsCompressor = node; createGain = node; createBiquadFilter = node; createBufferSource = node; createStereoPanner = node;
    createOscillator = () => { const o = node(); o.frequency.setValueAtTime = (f) => { if (f === 587) beeps.push(f); }; return o; };
    createBuffer = () => ({ getChannelData: () => new Float32Array(20) });
  }
  const win = { AudioContext: Ctx, localStorage }, a = createAudio({ win });
  a.unlock(); a.setMusicMuted(true);
  for (const goal of ['3', '3', '2', '2', '1', '1', '']) a.update({ speed: 0, state: 5 }, { goal });
  assert.equal(beeps.length, 3);
  assert.equal(createAudio({ win }).musicMuted(), true);
  assert.equal(createAudio({ win: {} }).musicMuted(), false);
});

test('the beat adds layers as the combo grows', async () => {
  const { levelFor } = await import('../../site/v3/game/audio/music.js');
  assert.deepEqual([0, 1, 2, 4, 6, 10].map((c) => levelFor(c, false)), [0, 1, 2, 3, 4, 4]);
  assert.equal(levelFor(0, true), 1);
});

test('audio has every method the menu and the page call', async () => {
  const { createAudio } = await import('../../site/v3/game/audio/audio.js');
  const { readFile } = await import('node:fs/promises');
  const src = await Promise.all(['ui/menu.js', 'app.js'].map((f) => readFile(new URL(`../../site/v3/game/${f}`, import.meta.url), 'utf8')));
  const called = new Set(src.join('\n').match(/\baudio\??\.\w+(?=\()/g).map((m) => m.split('.')[1]));
  const a = createAudio({ win: {} });
  for (const name of called) assert.equal(typeof a[name], 'function', name);
  a.setMuted(true); assert.equal(a.muted(), true);
});
