/* The detailed models while things change: every setting through linked carves, a rough road and a shake, on the small-swing board of wobble.mjs. Guide: tools/gear-test/README.md, "While things change".
     node tools/gear-lab/moving_lab.mjs [--board none] [--only wheels,truck.hanger] [--save f.json]
   What is asked, for small swings about rolling straight (nothing measured on a real board):
     carve    deg/s of turning per Nm he works with at his ankles, once a second at 20 and 31 mph (a push from his body on the deck, the other way on himself), and how far the turn runs behind the push
     bumps    deg/s the board is swung round by each mm one wheel of an axle stands higher than the other, six and twelve times a second at 22 mph, the rear axle meeting it later than the front
     shake    how fast a small shake grows at 34 and 56 mph under a rider who does nothing, 1/s */
import { fork } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { boardOf } from './board.mjs';
import { wobbleOf, linear, terms, worst } from './wobble.mjs';
import { settings, baseOf } from '../../site/v3/game/open/settings.js';
import { shapeOf, size } from '../gear-test/moving.mjs';
const { PI, hypot, cos, sin, abs, max } = Math, DEG = 180 / PI;

/** (i w - A) x = B for a small complex case: real matrix A, complex B as [re, im] pairs. */
function answer(A, w, B) {
  const n = A.length, M = A.map((r, i) => [...r.map((v, j) => [-v, i === j ? w : 0]), B[i].slice()]), mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]], div = (a, b) => { const d = b[0] ** 2 + b[1] ** 2; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
  for (let i = 0; i < n; i++) { let p = i; for (let k = i + 1; k < n; k++) if (hypot(...M[k][i]) > hypot(...M[p][i])) p = k; [M[i], M[p]] = [M[p], M[i]]; for (let k = 0; k < n; k++) if (k !== i) { const f = div(M[k][i], M[i][i]); for (let j = i; j <= n; j++) { const q = mul(f, M[i][j]); M[k][j] = [M[k][j][0] - q[0], M[k][j][1] - q[1]]; } } }
  return M.map((r, i) => div(r[n], r[i]));
}
function solveReal(A, r) { return answer(A.map((q) => q.map((v) => -v)), 0, r.map((v) => [v, 0])).map((z) => z[0]); }
/** What a force on (sideways, heading, deck lean, rider lean) does to the nine rates of linear(). */
const pushes = (M, f) => { const a = solveReal(M, f); return [0, 0, 0, ...a, 0, 0]; };
/** One board. Its bushings and wheels are read in the quick forms: only some are solved in full, and a sweep must not step from one kind to the other. */
export function movingOf(setup) {
  const b = boardOf(setup.build, { lb: setup.lb, wheel3d: false, bushings: 'fast' }), p = wobbleOf(b), track = b.ends.map((e) => e.track), out = {};
  for (const [name, V] of [['quick', 9], ['fast', 14]]) { const hz = 1, A = linear(p, V, { hz }), { M } = terms(p, V, { hz }), x = answer(A, 2 * PI * hz, pushes(M, [0, 0, 1, -1]).map((v) => [v, 0]))[4]; out[`${name}Turn`] = hypot(...x) * DEG; out[`${name}LateMs`] = ((-Math.atan2(x[1], x[0]) / (2 * PI) + 1) % 1) * 1000 / hz; }
  for (const hz of [6, 12]) { const V = 10, w = 2 * PI * hz, A = linear(p, V, { hz }), { M } = terms(p, V, { hz }), B = Array.from({ length: 9 }, () => [0, 0]), k = V / p.relax, C = p.stiffAt(V);
    p.ends.forEach((e, i) => { const tip = 1e-3 / track[i], d = i ? w * (p.a + p.c) / V : 0, z = [tip * cos(d), -tip * sin(d)], f = pushes(M, [0, 0, e.bush, 0]); for (let j = 0; j < 9; j++) { const g = f[j] + (j === 7 + i ? -k * C[i] * (i ? -1 : 1) * e.turn : 0); B[j][0] += g * z[0]; B[j][1] += g * z[1]; } }); // an axle tipped by the road is the same as a deck leaned the other way, to that truck
    out[`bump${hz}`] = hypot(...answer(A, w, B)[4]) * DEG; }
  for (const V of [15, 25]) out[`shake${V}`] = worst(p, V)?.grows ?? NaN; return out;
}
export const ASKED = [['quickTurn', 'Linked carves, 20 mph: turn per Nm', 'deg/s', 7], ['quickLateMs', '  behind his push', 'ms', 20], ['fastTurn', 'Linked carves, 31 mph: turn per Nm', 'deg/s', 7], ['fastLateMs', '  behind his push', 'ms', 20], ['bump6', 'Slow bumps, 22 mph: swung per mm', 'deg/s', 7], ['bump12', 'Quick bumps, 22 mph: swung per mm', 'deg/s', 7], ['shake15', 'A shake at 34 mph grows', '1/s', 0.2], ['shake25', 'A shake at 56 mph grows', '1/s', 0.2]]; // the last: the least counted, 7 = 7 % of what the board as it is does

if (process.env.MOVING_PART) process.on('message', ({ i, setup }) => process.send({ i, m: movingOf(setup) })); // processes, not threads: store.mjs answers a thread's messages itself
else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, base = baseOf(opt('board', 'none')), only = opt('only', '').split(',').filter(Boolean), save = opt('save', '');
  const S = settings({ fine: 5, all: true }).filter((s) => !s.key.startsWith('gear.') && (!only.length || only.some((o) => s.key === o || s.key.startsWith(`${o}.`)))), jobs = [base], rows = S.map((s) => ({ s, at: s.ways[0].at.map((q) => [q, jobs.push(q.setup(base)) - 1]) })), out = new Array(jobs.length); let next = 0, done = 0;
  await new Promise((ok, fail) => { for (let n = 0; n < Math.min(availableParallelism(), jobs.length); n++) { const w = fork(fileURLToPath(import.meta.url), [], { env: { ...process.env, MOVING_PART: '1' } }), go = () => { if (next < jobs.length) { w.send({ i: next, setup: jobs[next] }); next++; } else w.kill(); }; w.on('error', fail); w.on('exit', (code) => { if (code) fail(new Error(`a part stopped with ${code}`)); }); w.on('message', ({ i, m }) => { out[i] = m; if (++done === jobs.length) ok(); go(); }); go(); } });
  const num = (v) => (Number.isFinite(v) ? `${+v.toFixed(abs(v) < 1 ? 3 : abs(v) < 30 ? 2 : 0)}` : '-'); console.log(`As it is: ${ASKED.map(([k, name, unit]) => `${name.trim()} ${num(out[0][k])} ${unit}`).join('; ')}`);
  for (const { s, at } of rows) { console.log(`\n## ${s.name} (${s.key})${s.soon ? ', no ride knows it' : ''}\n      ${''.padEnd(38)} ${at.map(([q]) => (q.usual ? `${q.name ?? q.v}` : `(${q.v})`).slice(0, 7).padStart(7)).join(' ')} ${s.unit}`);
    for (const [k, name, unit, feel] of ASKED) { const least = feel === 7 ? 0.07 * abs(out[0][k]) : feel, ys = at.map(([, i]) => out[i][k]), use = at.map(([q], i) => [q, ys[i]]).filter(([q]) => q.usual), r = s.list ? { steps: (max(...ys) - Math.min(...ys)) / least, shape: '' } : shapeOf(use.map(([q]) => q.v), use.map(([, y]) => y), least); if (r.steps >= 1) console.log(`      ${name.padEnd(38)} ${ys.map((y) => num(y).padStart(7)).join(' ')} ${unit.padEnd(5)} ${size(r.steps, (s.list ? max(...ys) : use.at(-1)[1]) - (s.list ? Math.min(...ys) : use[0][1]), s.list ? Math.min(...ys) : use[0][1]).padEnd(18)} ${r.shape}`); } }
  if (save) writeFileSync(save, JSON.stringify({ base: out[0], rows: rows.map(({ s, at }) => ({ key: s.key, name: s.name, at: at.map(([q, i]) => ({ v: q.v, name: q.name, usual: q.usual, m: out[i] })) })) }));
}
