/* Where a wheel's load sits across it in a corner (skater/lip_load.js), against the 3D solves of the gear bench. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { footprint } from '../../tools/gear-lab/wheel3d.mjs';
import { youngOf } from '../../tools/gear-lab/urethane.mjs';
import { sectionOf } from '../../site/v3/game/skater/wheel_wear.js';
import { lipStrips, lipLoad, stiffOf, STRIPS } from '../../site/v3/game/skater/lip_load.js';

const DIR = new URL('../../tools/gear-lab/tables/wheels3d/', import.meta.url), TABLES = readdirSync(DIR).map((f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8')));
const sum = (a, from = 0, to = a.length) => a.slice(from, to).reduce((n, v) => n + v, 0), E = stiffOf(78);
const wheel = (o = {}) => ({ dia: 72, patch: 52, width: 65, lip: 'round', lipR: 9, coreDia: 34, coreW: 28, core: 0, ...o });
const shares = (L, gone, q, load = 233, out = 0) => Array.from(lipLoad(L, gone, E, load, q, out, new Float64Array(STRIPS)));
/** A solved wheel's own load in the same strips. */
function solved(table, L, load, q) {
  const f = footprint(table, load / E, q), s = new Array(STRIPS).fill(0); let all = 0;
  f.y.forEach((y, j) => { all += f.line[j] * f.dy[j]; for (let i = 0; i < STRIPS; i++) { const a = Math.min(y + f.dy[j] / 2, L.y[i] + L.w[i] / 2), b = Math.max(y - f.dy[j] / 2, L.y[i] - L.w[i] / 2); if (a > b) s[i] += f.line[j] * (a - b); } }); return s.map((v) => v / all);
}

test('stiffness by hardness is the bench\'s', () => { for (const a of [70, 78, 92]) assert.ok(Math.abs(stiffOf(a) * 1e6 / youngOf(a) - 1) < 1e-9); });

test('each strip carries what the 3D solves give it, within 2.5 % of the load on average, and the leading third within 13 %', () => {
  let e = 0, n = 0, worst = 0;
  for (const t of TABLES) {
    const s = t.shape, w = wheel({ dia: 2 * s.R, patch: s.patch, width: s.width, lipR: s.lipR, coreDia: s.coreDia, coreW: s.coreW }), S = sectionOf(w), yc = s.set * (s.width - s.coreW) / 2; S.core = [(yc + s.coreW / 2 + 0.5) / 1e3, (s.coreW / 2 - yc + 0.5) / 1e3]; const L = lipStrips(S);
    for (const load of [90, 233, 450]) for (const q of [-0.9, -0.4, 0, 0.4, 0.9]) { const a = shares(L, null, q, load), b = solved(t, L, load, q); for (let i = 0; i < STRIPS; i++) { e += (a[i] - b[i]) ** 2; n++; } worst = Math.max(worst, Math.abs(q > 0 ? sum(a, 8) - sum(b, 8) : sum(a, 0, 4) - sum(b, 0, 4))); }
  }
  assert.ok(Math.sqrt(e / n) < 0.025, `off by ${Math.sqrt(e / n)}`); assert.ok(worst < 0.13, `leading third off by ${worst}`);
});

test('the lip that leads carries more the harder the corner, and it is the outer one where the road pushes toward the board', () => {
  const L = lipStrips(sectionOf(wheel())), outer = [0, 0.3, 0.6, 0.9].map((q) => sum(shares(L, null, q), 8)); for (let i = 1; i < 4; i++) assert.ok(outer[i] > outer[i - 1] + 0.03, outer.join());
  const back = shares(L, null, -0.9).reverse(), on = shares(L, null, 0.9); on.forEach((v, i) => assert.ok(Math.abs(v - back[i]) < 0.01)); // a wheel with its core in the middle is its own mirror image
});

test('any worn wheel gets an answer: shares are positive and make one, and what is gone carries less', () => {
  for (const lip of [['round', 9], ['square', 1.5], ['thin_square', 2.5]]) for (const core of [-100, 0, 100]) {
    const S = sectionOf(wheel({ lip: lip[0], lipR: lip[1], core })), L = lipStrips(S), ring = (S.R - S.rc);
    for (const cut of [(i) => 0, (i) => 0.003, (i) => ring * 0.95, (i) => ring + 0.003, (i) => i * 0.001, (i) => (i < 6 ? 0 : 0.012), (i) => Math.max(0, 0.005 - L.drop[i] / 1e3)]) for (const q of [-1.5, -0.8, 0, 0.8, 1.5]) for (const load of [0, 30, 233, 1200]) for (const out of [-0.02, 0, 0.02]) {
      const s = shares(L, Float64Array.from({ length: STRIPS }, (_, i) => cut(i)), q, load, out); assert.ok(s.every((v) => v >= 0 && v <= 1) && Math.abs(sum(s) - 1) < 1e-9, `${lip} ${core} ${q} ${load}: ${s}`);
    }
  }
  const L = lipStrips(sectionOf(wheel({ lip: 'square', lipR: 1.5 }))), gone = new Float64Array(STRIPS); gone[8] = 0.002; assert.ok(shares(L, gone, 0.6)[8] < 0.5 * shares(L, null, 0.6)[8]);
});
