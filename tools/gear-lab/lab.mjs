/* The gear test bench: slow, detailed models of the parts of a skateboard, and the tables the game reads from them. Guide: README.md beside this file.
     node tools/gear-lab/lab.mjs wheels                         George's reference wheels side by side
     node tools/gear-lab/lab.mjs wheel <name | '{"duroA":80,...}'> [--load N] [--speed m/s] [--road asphalt|smooth|rough]   one wheel: patch, curve, numbers
     node tools/gear-lab/lab.mjs sweep <field> <v1,v2,...> [--of <name>]   one property of a wheel from low to high, all else left alone
     node tools/gear-lab/lab.mjs check                          do the wheels behave as George reports?
     node tools/gear-lab/lab.mjs live <name>                    a wheel in the numbers the live game uses today, beside what the game has
     node tools/gear-lab/lab.mjs table <name> --out <file.json> side force over slip angle, load and speed, in the shared table form */
import { writeFileSync } from 'node:fs';
import { WHEELS, REPORTS, KINDS } from './reference.mjs';
import { ROADS } from './friction.mjs';
import { sideForce, ANGLES } from './wheel.mjs';
import { build, summary, liveForm } from './summary.mjs';
import { tabulate } from './table.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const load = +opt('load', 233), speed = +opt('speed', 10), road = ROADS[opt('road', 'asphalt')], of = opt('of', 'usual'), out = opt('out', ''), [cmd = 'wheels', a, b] = args;
const specOf = (x) => { if (WHEELS[x]) return WHEELS[x]; try { return JSON.parse(x); } catch { console.error(`No wheel "${x}". Known: ${Object.keys(WHEELS).join(', ')}, or a JSON object.`); process.exit(2); } }, f = (v, d = 2) => v.toFixed(d).padStart(7);
const HEAD = `${'peak'.padStart(7)}${'at deg'.padStart(7)}${'slide'.padStart(7)}${'ratio'.padStart(7)}${'90 deg'.padStart(7)}${'stiff'.padStart(7)}${'roll %'.padStart(7)}${'N/mm'.padStart(7)}${'MPa'.padStart(7)}`;
const row = (s) => f(s.peak) + f(s.at, 0) + f(s.slide) + f(s.ratio) + f(s.sideways) + f(s.stiff, 1) + f(s.crr * 100) + f(s.spring, 0) + f(s.pressure / 1e6);

if (cmd === 'wheels') { console.log(`${''.padEnd(54)}${HEAD}`); for (const [k, w] of Object.entries(WHEELS)) console.log(w.name.padEnd(54) + row(summary(w, { load, speed, road }))); console.log('\npeak: most side force over load. slide: the same at 40 to 60 degrees of slide. ratio: peak over slide, high is icy. stiff: side force per radian near straight. roll: rolling resistance. N/mm: spring it gives the road\'s bumps.'); }
else if (cmd === 'wheel') { const spec = specOf(a), built = build(spec, road), s = summary(spec, { load, speed, road, built }); console.log(`${spec.name ?? a}\npatch ${(s.patchLong * 1e3).toFixed(1)} mm long, ${(s.patchWide * 1e3).toFixed(0)} mm wide, ${(s.pressure / 1e6).toFixed(2)} MPa\n${HEAD}\n${row(s)}\n\ndeg   side force / load   slides %   hottest C`); for (const al of ANGLES) { const q = sideForce(built.w, built.st, built.mu, load, al, speed); console.log(`${(al * 180 / Math.PI).toFixed(1).padStart(5)} ${f(q.muY)} ${'#'.repeat(Math.round(q.muY * 40)).padEnd(52)} ${f(q.slid * 100, 0)} ${f(q.hot, 0)}`); } }
else if (cmd === 'sweep') { if (!a || !b || !WHEELS[of]) { console.error('sweep <field> <v1,v2,...> [--of <known wheel>]'); process.exit(2); } console.log(`${a.padEnd(12)}${HEAD}`); for (const v of b.split(',')) console.log(v.padEnd(12) + row(summary({ ...WHEELS[of], [a]: Number.isNaN(+v) ? v : +v }, { load, speed, road }))); }
else if (cmd === 'check') { const seen = new Map(), s = (k) => { if (!seen.has(k)) seen.set(k, summary(WHEELS[k], { load, speed, road })); return seen.get(k); }; const tally = {}; for (const r of REPORTS) { const ok = r.ask(s), t = (tally[r.kind] ||= [0, 0]); t[1]++; if (ok) t[0]++; console.log(`${ok ? 'holds ' : 'NOT SO'}  [${r.kind}]  ${r.says}`); } console.log(''); for (const k in tally) console.log(`${k}: ${tally[k][0]} of ${tally[k][1]} hold. ${KINDS[k]}`); }
else if (cmd === 'live') { const { compileWheel } = await import('../../site/v3/game/skater/hardware.js'), spec = specOf(a), lab = liveForm(spec, { load, road }), now = compileWheel({ diameter: spec.dia, contactPatch: spec.patch, duroA: spec.duroA, rebound: spec.rebound, lipProfile: spec.lip }); console.log(`${''.padEnd(14)}${'bench'.padStart(9)}${'game now'.padStart(10)}`); for (const k of ['muPeak', 'alphaPeakRad', 'cornerStiff', 'muSlideBase', 'speedHalfV', 'falloffExp', 'loadExp', 'crr']) console.log(k.padEnd(14) + lab[k].toFixed(4).padStart(9) + now[k].toFixed(4).padStart(10)); }
else if (cmd === 'table') { const spec = specOf(a), { w, st, mu } = build(spec, road), t = tabulate({ model: 'wheel side force', made: { wheel: spec, road }, axes: [{ name: 'load', unit: 'N', values: [80, 160, 240, 340, 480] }, { name: 'speed', unit: 'm/s', values: [2, 5, 9, 14, 20, 28] }, { name: 'slip', unit: 'rad', values: ANGLES, mirror: true }], units: { muY: 'side force over load', Mz: 'Nm' }, odd: ['muY', 'Mz'] }, (F, V, al) => { const q = sideForce(w, st, mu, F, al, V); return { muY: q.muY, Mz: q.Mz }; }); if (out) writeFileSync(out, JSON.stringify(t)); console.log(`${t.out.muY.data.length} points${out ? `, written to ${out}` : ''}`); }
else { console.error('wheels, wheel, sweep, check, live or table'); process.exitCode = 2; }
