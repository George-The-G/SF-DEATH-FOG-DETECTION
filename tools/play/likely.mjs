/* From which side real causes throw him in a slide, and how hard: the weights LIKELY in site/v3/animations/chaos.js. Every cause of animations/knocks.js is thrown at him again and again through made-up slides to both sides; what it does to his
   tipping and to the board's turning in the first 0.4 s is read as a push from one side and a twist. A direction counts as often as he meets the cause (OFTEN) times how hard it throws him from there. How a push then grows is measured at each moment by the probe.
     node tools/play/likely.mjs [tries of each kind at each moment, 6] [crack=5,dust=40]     the second: other guesses of how often, to see what hangs on them */
import { createCompare } from '../../site/v3/animations/compare.js';
import { createKnocks, OFTEN } from '../../site/v3/animations/knocks.js';
import { PROBE, NAMES, again } from '../../site/v3/animations/chaos.js';

const tries = +(process.argv[2] || 6), often = { ...OFTEN, ...Object.fromEntries((process.argv[3] || '').split(',').filter(Boolean).map((t) => t.split('=')).map(([k, v]) => [k, +v])) }, FLOOR = 0.1, LONG = 204;
let a = 77, K; const r = () => (a = (a * 48271) % 2147483647) / 2147483647, R = (lo, hi) => lo + (hi - lo) * r(); for (let i = 0; i < 9; i++) r();
const C = createCompare({}), w = Array(10).fill(0), all = Object.values(often).reduce((x, y) => x + y), by = {}; C.wrap = (q) => { K = createKnocks(q); return K.world; };
const slides = Array.from({ length: 12 }, (_, i) => ({ mph: Math.round(R(20, 38)), up: Math.round(R(-75, 75)), hold: R(500, 1500), way: i % 2 ? 1 : -1, lb: Math.round(R(130, 220)), shape: i % 4 < 2 ? 'none' : 'double' }));
for (const o of slides) {
  C.load({ id: 'likely', name: '', ride: 'slide', ...o, sides: [{ name: 'He' }] }); C.still = true; C.reset(); const asks = [], saves = [], b = C.riders[0].body, mass = b.sim.bio.cfg.mass;
  for (let i = 0; i < LONG; i++) { if (i % 10 === 0) saves[i] = [b.save(), [...b.sim.bio.heavy]]; C.step(1 / 60 + 1e-7); asks.push(C.riders[0].asked); }
  const go = (i, kind, how) => { again(b, ...saves[i]); K.clear(); if (kind) K.begin(kind, b, how); const q = []; for (let k = 0; k < 24; k++) { K.tick(b, 1 / 60); b.step(asks[Math.min(LONG - 1, i + k)], {}, () => {}); const p = b.sim.bio.s; q.push([p.thetaLatV, p.thetaLonV, b.sim.s.r, p.hCom]); } return q; };
  for (let i = 20; i < 150; i += 10) { const base = go(i); for (const kind in often) for (let n = 0; n < tries; n++) {
    const g = go(i, kind, { hard: r(), way: r() < 0.5 ? 1 : -1, turn: R(-Math.PI, Math.PI) }); let most = -1, lat = 0, lon = 0, yaw = 0;
    for (let k = 3; k < 24; k++) { const M = 1.08 * mass * g[k][3] / PROBE.push, x = (g[k][0] - base[k][0]) * M, y = (g[k][1] - base[k][1]) * M, t = (g[k][2] - base[k][2]) / PROBE.twist, size = Math.hypot(x, y) + Math.abs(t); if (size > most) { most = size; lat = x * o.way; lon = y; yaw = t * o.way; } } // told for a slide to the right
    const c = often[kind] / all / (slides.length * 13 * tries), push = Math.hypot(lat, lon), at = (Math.atan2(lat, lon) / (Math.PI / 4) + 8) % 8, j = Math.floor(at), e = by[kind] ??= [0, 0]; // between two sides it counts for both
    w[j % 8] += c * push * (1 - at + j); w[(j + 1) % 8] += c * push * (at - j); w[yaw > 0 ? 8 : 9] += c * Math.abs(yaw); e[0] += push * PROBE.push; e[1] += Math.abs(yaw);
  } }
}
for (const k in by) console.log(k.padEnd(8), `like a push of ${(by[k][0] / (slides.length * 13 * tries)).toFixed(1)} kg m/s and a twist of ${(by[k][1] / (slides.length * 13 * tries)).toFixed(2)} rad/s`);
const sum = w.reduce((x, y) => x + y), told = w.map((v) => +((1 - FLOOR) * v / sum + FLOOR / 10).toFixed(3)); told.forEach((v, k) => console.log(`${(100 * v).toFixed(1).padStart(5)} %  ${NAMES[k]}`)); console.log(`LIKELY = [${told.join(', ')}]`);
