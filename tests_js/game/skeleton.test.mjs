// His skeleton as one jointed body (render/skeleton.js, STYLE.whole in render/pose.js; a trial, off in the game), and arms that stay as long as they are (pose.js, for everybody).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createPose, STYLE } from '../../site/v3/game/render/pose.js';
import { CHEST } from '../../site/v3/game/skater/biomech.js';
import { ARMS } from '../../site/v3/game/skater/arms.js';
import { J, BONE } from '../../site/v3/game/render/rig.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';

const flat = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };
const on = (f) => { const was = [CHEST.on, ARMS.on, STYLE.joined, STYLE.whole], put = (v) => { [CHEST.on, ARMS.on, STYLE.joined, STYLE.whole] = v; }; put([1, 1, 1, 1]); try { return f(); } finally { put(was); } };
/* one slide, drawn every tick; see(joints, body, pose, tick) */
function ride({ up = 80, dir = 1, stance = 1, v = 14, ticks = 150, slide = true, mix = null }, see) {
  const b = createBody(flat, 'skater'), th = newThumb(), p = createPose(), mem = { j: new Float32Array(51) }; b.setPreset('ryan_zm1'); b.s.stance = th.stance = stance; b.s.skill = 0.7; b.place(0, 0, 0, v); th.size(390, 844, 590, 1); th.down(1, 195, 700, 0);
  for (let k = 1; k < ticks; k++) {
    const t = (k * 1000) / 60; th.move(1, 195 + (slide ? dir * (t < 600 ? -25 * Math.max(0, (t - 250) / 350) : 115 * Math.min(1, (t - 600) / 90)) : 0), 700 - up * Math.min(1, t / 250), t); th.feel(false, b.s.on); const i = th.read(t);
    b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); if (mix) mix(b, k); p(mem, b.s, 1 / 60, b.s.slide); see(mem.j, b, p, k);
  }
}
const far = (j, a, b) => Math.hypot(j[a * 3] - j[b * 3], j[a * 3 + 1] - j[b * 3 + 1], j[a * 3 + 2] - j[b * 3 + 2]);
const slides = (f) => { for (const up of [80, 60, -45]) for (const dir of [1, -1]) for (const stance of [1, -1]) f({ up, dir, stance }); };

for (const [name, wrap] of [['the skater of today', (f) => f()], ['the connected one', on]]) test(`no arm is pulled longer than it is, glove on the road or not: ${name}`, () => wrap(() => slides((o) => ride(o, (j, b, p, k) => {
  for (let s = 0; s < 2; s++) { const u = far(j, J.SHN + s, J.ELBN + s) - BONE.upper, f = far(j, J.ELBN + s, J.HANDN + s) - BONE.fore; assert.ok(Math.abs(u) < 0.005 && Math.abs(f) < 0.005, `${JSON.stringify(o)} tick ${k}: ${u}, ${f}`); }
}))));

test('connected: his shoulders are where the physics has them, and the glove is on the road once the slide stands', () => on(() => slides((o) => ride(o, (j, b, p, k) => {
  if (k < 110) return; const want = p.want.chest; assert.ok(Math.abs(p.at[4] - want) < 0.2, `${JSON.stringify(o)} tick ${k}: ${p.at[4]} for ${want}`); if (o.up > 70) assert.ok(Math.min(j[J.HANDN * 3 + 1], j[J.HANDT * 3 + 1]) < 0.08, `${JSON.stringify(o)} tick ${k}`);
}))));

test('connected: in a tuck both hands lie behind his back', () => on(() => ride({ up: 95, slide: false, v: 17 }, (j, b, p, k) => {
  if (k < 100) return; for (const h of [J.HANDN, J.HANDT]) assert.ok(far(j, h, J.HIPS) < 0.35, `tick ${k}: hand ${far(j, h, J.HIPS)} m from his hips`);
})));

test('connected: a jolt from the road goes through back, neck and knees, and dies away', () => on(() => {
  const run = (jolt) => { const all = []; ride({ up: 0, slide: false, ticks: 140, mix: (b, k) => { if (jolt && k >= 60 && k < 64) b.s.bio.pushUp += 14; } }, (j) => all.push(Float32Array.from(j))); return all; }, a = run(false), b = run(true);
  const off = (joint, from, to) => Math.max(...a.slice(from, to).map((q, i) => Math.hypot(...[0, 1, 2].map((n) => q[joint * 3 + n] - b[from + i][joint * 3 + n]))));
  for (const [name, joint] of Object.entries({ hips: J.HIPS, chest: J.CHEST, head: J.HEAD, knee: J.KNEEN })) { assert.ok(off(joint, 59, 90) > 0.002, `${name} moved ${off(joint, 59, 90)}`); assert.ok(off(joint, 125, 138) < 0.01, `${name} still ${off(joint, 125, 138)}`); console.log(`# ${name}: ${(off(joint, 59, 90) * 100).toFixed(1)} cm`); }
}));

test('connected: his neck keeps his head steady; it moves no more against his chest than on the skater of today', () => {
  const shake = () => { let sum = 0, n = 0; for (const dir of [1, -1]) { const a = []; ride({ up: -45, dir }, (j) => a.push([0, 1, 2].map((i) => j[J.HEAD * 3 + i] - j[J.CHEST * 3 + i]))); for (let k = 13; k < a.length - 13; k++) for (let i = 0; i < 3; i++) { let m = 0; for (let d = -12; d <= 12; d++) m += a[k + d][i] / 25; sum += (a[k][i] - m) ** 2; n++; } } return Math.sqrt(sum / n); };
  const today = shake(), now = on(shake); assert.ok(now < today * 1.15, `${now} m, today ${today} m`);
});
