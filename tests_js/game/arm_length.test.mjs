// An arm stays as long as it is, whatever pulls at it (keepArms in render/pose.js): a glove held on the road used to draw the forearm up to 13 cm too long.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createPose } from '../../site/v3/game/render/pose.js';
import { BTN } from '../../site/v3/game/core/const.js';
import { J, BONE } from '../../site/v3/game/render/rig.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';

const flat = { minute: 0, surface: (x, z, hx, hz, o = {}) => Object.assign(o, { y: 0, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: 0, halfW: 500, tx: 1, tz: 0, grade: 0, node: -1, wet: 0 }), collide: (x, z, r, o = {}) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x, z) => ({ x, z, tx: 1, tz: 0, edge: 0, s: x }) };
/* one slide, drawn every tick; see(joints, body, pose, tick) */
function ride({ up = 80, dir = 1, stance = 1, v = 14, ticks = 150, skill = 0.7, grab = 0 }, see) {
  const b = createBody(flat, 'skater'), th = newThumb(), p = createPose(), mem = { j: new Float32Array(51) }; b.setPreset('ryan_zm1'); b.s.stance = th.stance = stance; b.s.skill = skill; b.place(0, 0, 0, v); th.size(390, 844, 590, 1); th.down(1, 195, 700, 0);
  for (let k = 1; k < ticks; k++) {
    const t = (k * 1000) / 60; th.move(1, 195 + dir * (t < 600 ? -25 * Math.max(0, (t - 250) / 350) : 115 * Math.min(1, (t - 600) / 90)), 700 - up * Math.min(1, t / 250), t); th.feel(false, b.s.on); const i = th.read(t);
    b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); if (grab && k > 70) b.s.grab = grab; p(mem, b.s, 1 / 60, b.s.slide); see(mem.j, b, p, k);
  }
}
const far = (j, a, b) => Math.hypot(j[a * 3] - j[b * 3], j[a * 3 + 1] - j[b * 3 + 1], j[a * 3 + 2] - j[b * 3 + 2]);
const slides = (f) => { for (const up of [80, 60, -45]) for (const dir of [1, -1]) for (const stance of [1, -1]) f({ up, dir, stance }); };


test('no arm is drawn longer or shorter than it is, glove on the road or not', () => slides((o) => ride(o, (j, b, p, k) => {
  for (let s = 0; s < 2; s++) { const u = far(j, J.SHN + s, J.ELBN + s) - BONE.upper, f = far(j, J.ELBN + s, J.HANDN + s) - BONE.fore; assert.ok(Math.abs(u) < 0.005 && Math.abs(f) < 0.005, `${JSON.stringify(o)} tick ${k}: ${u}, ${f}`); }
})));

test('the glove still lies on the road once a low slide stands', () => slides((o) => o.up > 70 && ride(o, (j, b, p, k) => { if (k > 115) assert.ok(Math.min(j[J.HANDN * 3 + 1], j[J.HANDT * 3 + 1]) < 0.08, `${JSON.stringify(o)} tick ${k}`); })));

test('a hand on the road never snaps: its speed does not jump', () => {
  let jumps = 0; for (const v of [6, 9, 13, 18]) for (const dir of [1, -1]) for (const skill of [0.1, 1]) for (const up of [40, 60, 80]) {
    const seen = []; ride({ up, dir, v, skill }, (j) => { seen.push([0, 1].map((s) => [0, 1, 2].map((n) => j[(J.HANDN + s) * 3 + n] - j[(J.SHN + s) * 3 + n]))); const [a, b, c] = seen.slice(-3); if (c) for (const s of [0, 1]) if (Math.hypot(...[0, 1, 2].map((n) => c[s][n] - 2 * b[s][n] + a[s][n])) * 60 > 6) jumps++; });
  }
  assert.ok(jumps <= 10, `${jumps} times by more than 6 m/s in one frame`);
});

test('in a slide grab the hand holds the board, also when he does not crouch deep', () => {
  for (const [grab, hand] of [[10, 1], [11, 0], [12, 0]]) for (const up of [80, 50, 10]) for (const stance of [1, -1]) {
    const off = []; ride({ up, stance, v: 9, grab, ticks: 125 }, (j, b, p, k) => { if (k < 100 || p.want.road[hand] > 0.05) return; const lead = b.s.fakie ? -1 : 1, zs = stance === -1 ? 1 : -1, H = p.want.hold[hand], h = (J.HANDN + (lead > 0 ? hand : 1 - hand)) * 3; off.push(Math.hypot(j[h] * lead - H[0], j[h + 1] - H[1], j[h + 2] * zs - H[2])); });
    if (!off.length) continue; // that hand is on the road
    off.sort((a, b) => a - b); const mid = off[off.length >> 1]; assert.ok(mid < 0.085, `grab ${grab}, thumb ${up} up, stance ${stance}: ${mid.toFixed(3)} m from its place`);
  }
});

test('landing an ollie, a kickflip or a shuv, no hand jumps from one frame to the next', () => { // his arms go over from the trick's to the simulated ones in 0.3 s; at once was 40 to 50 cm in a frame (2026-12-29)
  for (const [name, steer, thr] of [['ollie', 0, 0], ['kickflip', 127, 0], ['shuv', 0, -127]]) for (const v of [5, 11]) for (const stance of [1, -1]) for (const hold of [6, 20]) {
    const b = createBody(flat, 'skater'), p = createPose(), mem = { j: new Float32Array(51) }; b.setPreset('ryan_zm1'); b.s.stance = stance; b.place(0, 0, 0, v); let was = null, air = false, land = 0, most = 0;
    for (let k = 0; k < 170; k++) {
      b.step(k >= 40 && k < 40 + hold ? { steer: 0, thr: 100, btn: BTN.JUMP } : name !== 'ollie' && k === 42 + hold ? { steer, thr, btn: BTN.TRICK } : { steer: 0, thr: 0, btn: 0 }, {});
      if (b.s.air > 0) air = true; else if (air && !land) land = k; p(mem, b.s, 1 / 60, b.s.slide);
      if (was && land && k < land + 25) for (const h of [J.HANDN, J.HANDT]) most = Math.max(most, Math.hypot(...[0, 1, 2].map((n) => mem.j[h * 3 + n] - was[h * 3 + n]))); was = Float32Array.from(mem.j);
    }
    assert.ok(land, `${name} at ${v} m/s lands`); assert.ok(most < 0.15, `${name} at ${v} m/s, stance ${stance}, held ${hold}: ${most.toFixed(2)} m in one frame`);
  }
});

test('an elbow never jumps to the other side of its arm, in linked slides and in slide grabs', () => {
  let jumps = 0, most = 0; const near = (seen) => { const [a, b] = seen.slice(-2); if (b) for (const s of [0, 1]) { const d = Math.hypot(...[0, 1, 2].map((n) => b[s][n] - a[s][n])) * 60; most = Math.max(most, d); if (d > 9) jumps++; } };
  for (const grab of [0, 10, 11, 12, 13]) for (const v of [9, 14]) for (const dir of [1, -1]) for (const up of [80, 50]) for (const stance of [1, -1]) {
    const seen = [], b = createBody(flat, 'skater'), th = newThumb(), p = createPose(), mem = { j: new Float32Array(51) }; b.setPreset('ryan_zm1'); b.s.stance = th.stance = stance; b.place(0, 0, 0, v); th.size(390, 844, 590, 1); th.down(1, 195, 700, 0);
    for (let k = 1; k < 200; k++) {
      const t = (k * 1000) / 60, over = Math.min(1, Math.max(0, (t - 600) / 90)) - 2 * Math.min(1, Math.max(0, (t - 1500) / 110)); th.move(1, 195 + dir * 110 * over, 700 - up * Math.min(1, t / 250), t); th.feel(false, b.s.on); const i = th.read(t);
      b.step({ steer: i.steer, thr: i.thr, btn: i.btn, intent: th.intent(t, b.s.speed) }, {}); if (grab && k > 70 && k < 130) b.s.grab = grab; p(mem, b.s, 1 / 60, b.s.slide); if (k > 5) { seen.push([0, 1].map((s) => [0, 1, 2].map((n) => mem.j[(J.ELBN + s) * 3 + n] - mem.j[(J.SHN + s) * 3 + n]))); near(seen); }
    }
  }
  assert.ok(jumps <= 2, `${jumps} times faster than 9 m/s, the most ${most.toFixed(1)}`);
});
