/** Cloth and the clothes cut from it (site/v3/game/render/cloth.js, garments.js): they hold together in any wind, move more when there is more of it, and stay on the body. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { gust, noise } from '../../site/v3/game/render/cloth.js';
import { cutOutfit, CLOTH } from '../../site/v3/game/render/garments.js';

const DT = 1 / 60, far = (c, i) => Math.hypot(c.X[3 * i] - c.T[3 * i], c.X[3 * i + 1] - c.T[3 * i + 1], c.X[3 * i + 2] - c.T[3 * i + 2]);
/** How much the points move from one picture to the next once the wind has settled (mm). */
function flutter(top, legs, wind, o = {}) { const { cloth: c } = cutOutfit(top, legs, 1); let sum = 0, was; for (let f = 0; f < 240; f++) { was = c.X.slice(); c.step(DT, wind, o); if (f >= 120) sum += Math.sqrt(c.X.reduce((s, x, i) => s + (x - was[i]) ** 2, 0) / c.n); } assert.ok(c.X.every(Number.isFinite)); return (sum / 120) * 1000; }

test('still air leaves the clothes still, and they flap more the harder it blows', () => {
  assert.deepEqual([...CLOTH].sort(), ['hoodie', 'long', 'open', 'shorts', 'tee']);
  for (const [t, l] of [['hoodie', 'long'], ['tee', 'shorts'], ['open', 'long']]) { const m = [0, 3, 13].map((x) => flutter(t, l, { x, y: 0, z: 0 })); assert.ok(m[0] < 0.2 && m[1] > 1 && m[2] > 2 * m[1], `${t} ${m}`); }
});

test('wet cloth is heavier and flaps less', () => { const w = { x: 12, y: 0, z: 0 }; assert.ok(flutter('hoodie', 'long', w, { wet: 1 }) < flutter('hoodie', 'long', w)); });

test('nothing tears or leaves the body: in a hurricane, with odd pictures, in either stance, while he folds up and swings his arms', () => {
  for (const side of [1, -1]) for (const [t, l] of [['hoodie', 'long'], ['tee', 'shorts'], ['open', 'long']]) {
    const s = cutOutfit(t, l, side), c = s.cloth, j = s.joints.slice(); for (let f = 0; f < 400; f++) {
      const q = Math.sin(f / 9); for (let i = 0; i < 51; i++) s.joints[i] = j[i] + 0.12 * q * Math.sin(i * 2.7); s.mid[2] = 0.05 * q;
      c.step([DT, 0.004, 0.05, 0.2, 0][f % 5], { x: 45 * Math.cos(f / 30), y: 5 * q, z: 45 * Math.sin(f / 30) }, { floor: 0.01, gravity: f % 60 < 20 ? 0 : 20 });
    }
    for (const p of c.pieces) for (let r = 0; r < p.rows; r++) for (let k = 0; k < p.cols; k++) assert.ok(far(c, p.at + r * p.cols + k) < 0.75, `${t} ${p.on} ${r} ${k}`);
    for (let i = 0; i < c.n; i++) assert.ok(c.X[3 * i + 1] > 0);
  }
});

test('after a jump they lie on him at once, and a pause changes nothing', () => {
  const { cloth: c, joints } = cutOutfit('open', 'long'); for (let f = 0; f < 60; f++) c.step(DT, { x: 14, y: 0, z: 3 }); const was = c.X.slice(); c.step(0, { x: 14, y: 0, z: 3 }); assert.deepEqual(c.X, was);
  for (let i = 0; i < 51; i += 3) joints[i] += 3; c.reset(); for (let i = 0; i < c.n; i++) assert.equal(far(c, i), 0);
});

test('gusts come and go about the mean wind, and noise is smooth where it repeats', () => {
  let sum = 0, lo = 1e9, hi = 0; for (let t = 0; t < 400; t += 0.1) { const g = gust({ wx: 12, wz: 0 }, t), v = Math.hypot(g.x, g.z); sum += v; lo = Math.min(lo, v); hi = Math.max(hi, v); } assert.ok(Math.abs(sum / 4000 - 12) < 2.5 && lo < 9 && hi > 16, `${sum / 4000} ${lo} ${hi}`);
  assert.ok(Math.abs(noise(31.999, 4.5, 4.5) - noise(0.001, 4.5, 4.5)) < 0.01); assert.ok(Math.abs(noise(-0.001, -3.2, 0.4) - noise(0.001, -3.2, 0.4)) < 0.01);
});
