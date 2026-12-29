/* The bushing half of the gear test bench. Guide: README.md beside this file.
     node tools/gear-lab/bushing_lab.mjs solve                 work out the bushings of bushing_plan.mjs (about 40 minutes on four cores, once; kept in tables/bushings)
     node tools/gear-lab/bushing_lab.mjs fast                  how far off the fast form is, on bushings it was not made from
     node tools/gear-lab/bushing_lab.mjs known                 the solver against textbook answers and a maker's load figures
     node tools/gear-lab/bushing_lab.mjs check                 do bushings rank as makers and riders say?
     node tools/gear-lab/bushing_lab.mjs sweep <field> <v1,v2,...> [--truck '{...}'] [--load N]   one setting of both bushings or of the truck (nut, gap, seat, seatDepth) from low to high
     node tools/gear-lab/bushing_lab.mjs loop [--truck ...]    lean over and back slowly: what friction in the washers and seat keeps
     node tools/gear-lab/bushing_lab.mjs table --out t.json [--truck ...]   moment over lean, lean rate and load, in the shared table form
   A truck: { gap, seat, seatDepth, nut (eighths of a turn), bs: { duro, shape, dia, high, reb, washer, cupH, wall, insert }, rs: {...} }. The page's own boards: --board none|single|double --end front|rear.
   sweep uses the fast form, good for comparing; --slow solves instead (minutes for each new bushing). table solves, because that is what a game would read; --fast skips that. */
import { writeFileSync } from 'node:fs';
import { stackOf, leanCurve, settle } from './bushing.mjs';
import { placed, assemble, MOONEY } from './bushing_solve.mjs';
import { STEPS, HELD, PLACED } from './bushing_plan.mjs';
import { solve, get, quick } from './store.mjs';
import { solid } from './solid.mjs';
import { tabulate } from './table.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
import { USUAL, REPORTS, KNOWN, PADS } from './bushing_reference.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, slow = args.includes('--slow') && args.splice(args.indexOf('--slow'), 1);
const swift = args.includes('--fast') && args.splice(args.indexOf('--fast'), 1), board = opt('board', ''), end = opt('end', 'front'), given = board ? freshBuild(board)[end] : JSON.parse(opt('truck', '{}')), load = +opt('load', 450), out = opt('out', ''), [cmd = 'check', a, b] = args, from = slow || (cmd === 'table' && !swift) ? get : quick, D = Math.PI / 180, DEGS = [2, 5, 10, 15, 20, 25];
const truck = (o = {}, both = {}) => ({ ...USUAL, ...given, ...o, bs: { ...USUAL.bs, ...given.bs, ...both, ...o.bs }, rs: { ...USUAL.rs, ...given.rs, ...both, ...o.rs } }), curve = (t, src = from, L = load) => leanCurve(stackOf(t, src), L, DEGS).map((c) => c.M), f = (v, d = 1) => v.toFixed(d).padStart(7), HEAD = DEGS.map((d) => `${d} deg`.padStart(7)).join('');

if (cmd === 'solve') console.log(`${await solve(Object.values(PLACED), (m) => console.log(m))} solved, the rest was there`);
else if (cmd === 'fast') { let sum = 0, n = 0, worst = 0; console.log(`Nm to lean the hanger, ${load} N on the truck\n${''.padEnd(24)}${HEAD}`); for (const k of [...Object.keys(HELD), 'cone', 'cup4']) { const p = { ...STEPS, ...HELD }[k], t = truck({ seat: p.seat ?? 'cb', seatDepth: p.seatDepth ?? 2 }, p), s = curve(t, get), q = curve(t, quick); console.log(`${k.padEnd(18)}solved${s.map((v) => f(v)).join('')}\n${''.padEnd(18)}fast  ${q.map((v) => f(v)).join('')}`); if (HELD[k]) s.forEach((v, i) => { const e = Math.abs(q[i] / v - 1); sum += e; n++; worst = Math.max(worst, e); }); } console.log(`\nnot made from these ${Object.keys(HELD).length}: ${(100 * sum / n).toFixed(0)} % off on average, ${(100 * worst).toFixed(0)} % at worst`); }
else if (cmd === 'known') { for (const k of KNOWN) { const r = k.run(); console.log(`${k.says.padEnd(66)} model ${r.got.toFixed(2)}   known ${r.want.toFixed(2)}`); } for (const k of PADS) { const r = k.run(); console.log(`${k.says.padEnd(66)} model ${r.free.toFixed(0)} (lying free) to ${r.glued.toFixed(0)} (stuck)   maker ${k.psi} psi`); } }
else if (cmd === 'check') { const seen = new Map(), m = (o = {}, both = {}) => { const k = JSON.stringify([o, both]); if (!seen.has(k)) seen.set(k, leanCurve(stackOf(truck(o, both), from), load, DEGS)); const c = seen.get(k); return (deg) => c[DEGS.indexOf(deg)].M; }; let bad = 0; for (const r of REPORTS) { const { ok, how } = r.ask(m); if (!ok) bad++; console.log(`${ok ? 'holds ' : 'NOT SO'}  ${r.says}\n        ${how}   (${r.from})`); } console.log(`\n${REPORTS.length - bad} of ${REPORTS.length} hold. None of them set a number in the model.`); }
else if (cmd === 'sweep') { console.log(`${a.padEnd(14)}${HEAD}   sits at mm`); for (const v of b.split(',')) { const x = Number.isNaN(+v) ? v : +v, t = ['nut', 'gap', 'seat', 'seatDepth'].includes(a) ? truck({ [a]: x }) : truck({}, { [a]: x }), s = stackOf(t, from), c = leanCurve(s, load, DEGS); console.log(v.padEnd(14) + c.map((q) => f(q.M)).join('') + f(settle(s, load) * 1e3, 2)); } }
else if (cmd === 'loop') { const t = truck(), p = placed(t.bs, t), q = assemble(p), s = solid(q.mesh, { parts: q.parts, mooney: MOONEY, mu: p.mu, tight: q.tight }), way = [2, 4, 6, 8, 10, 12, 10, 8, 6, 4, 2, 0], at = [[0, 0]]; s.go({ squeeze: 1.5, shift: 0, tilt: 0 }); for (const d of way) { const g = s.go({ squeeze: 1.5, shift: (t.gap / 2) * Math.sin(d * D), tilt: d * D }, { biggest: 0.3 }); at.push([d, -g.M]); } let into = 0, back = 0; for (let i = 1; i < at.length; i++) { const w = ((at[i][1] + at[i - 1][1]) / 2) * (at[i][0] - at[i - 1][0]); if (w > 0) into += w; else back -= w; } console.log(at.map(([d, M]) => `${d}: ${M.toFixed(0)}`).join('  ')); console.log(`friction keeps ${(100 * (1 - back / into)).toFixed(0)} % of the work of a slow lean to 12 degrees, on top of what the urethane keeps`); }
else if (cmd === 'table') { const t = truck(); if (from === get) await solve([placed(t.bs, t), placed(t.rs, t)], (m) => console.log(m)); const made = gameTable(t); if (out) writeFileSync(out, JSON.stringify(made)); console.log(`${made.out.M.data.length} points${out ? `, written to ${out}` : ''}`); }
else { console.error('solve, fast, known, check, sweep, loop or table'); process.exitCode = 2; }

/** M: moment that rights the hanger, held still. drag: what the urethane's loss adds while leaning at `rate` and takes away coming back, for swings of about 8 degrees. k: how many times stiffer at that rate. */
function gameTable(t) {
  const s = stackOf(t, from), SWING = 8 * D, still = new Map(), M = (lean, L) => { const k = `${lean} ${L}`; if (!still.has(k)) { const c = leanCurve(s, L, [lean / D])[0]; still.set(k, c); } return still.get(k); };
  return tabulate({ model: 'bushing stack', made: { truck: t, solver: from === get ? 'solved' : 'fast form' }, axes: [{ name: 'load', unit: 'N along the kingpin', values: [100, 250, 450, 700, 1000] }, { name: 'rate', unit: 'rad/s', values: [0.1, 0.5, 1.5, 4, 10] }, { name: 'lean', unit: 'rad, of the hanger about the pivot line', values: [0, 2, 4, 6, 8, 10, 13, 16, 20, 25, 30].map((d) => d * D) }], units: { M: 'Nm', drag: 'Nm', k: '', z: 'mm along the kingpin' } }, (L, rate, lean) => { const c = M(lean, L), e = s.dynamic(rate / SWING); return { M: c.M, drag: e.k * e.tan * M(SWING, L).M, k: e.k, z: c.z * 1e3 }; });
}
