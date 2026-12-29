/* The wheel table the live game reads. Guide: README.md beside this file, "Beside the live game".
     node tools/gear-lab/live_wheels.mjs make --shard 0/4     work out a quarter of the table (540 wheels in all, 5 seconds each: run the four quarters side by side)
     node tools/gear-lab/live_wheels.mjs join                 put the quarters together: tables/live_wheels.json, and from it the game's own copy
     node tools/gear-lab/live_wheels.mjs game                 only write the game's copy again from tables/live_wheels.json: site/v3/game/skater/bench_wheels_table.js
     node tools/gear-lab/live_wheels.mjs show [--share 1]     wheels by the game's rules alone, and as the game rides them with the bench mixed in at its share (or at another)
     node tools/gear-lab/live_wheels.mjs rides [--boards none,single,double] [--shares 0,0.5,1]
                                                              the game's own skater on the wheels at the far ends of hardness and rebound, at each share: the gear test's rides (a second a line)
   The game reads the table in site/v3/game/skater/bench_wheels.js: what is taken, what is left to the game's rules and why is said there. A test holds the two copies of the table together.

   Every wheel of the table has beveled lips and a centre set core, and no solved 3D shape, so that the table has no steps between solved and unsolved shapes.
   Kept in tables/live_wheels.json but not read by the game: the slip angle at the limit (read off a grid of whole degrees, too coarse for a ratio), how fast a slide fades with speed, the load exponent (bench and game differ there in ways no measurement has settled) and rolling resistance (the bench's is a guess). */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tabulate } from './table.mjs';
import { liveForm, build } from './summary.mjs';

export const AXES = [{ name: 'duro', unit: 'A', values: [72, 75, 78, 82, 86, 92] }, { name: 'rebound', unit: '', values: [0.4, 0.55, 0.75, 0.9, 0.95] }, { name: 'patch', unit: 'mm', values: [28, 36, 44, 52, 65, 75] }, { name: 'dia', unit: 'mm', values: [58, 72, 85] }];
/** The bench's wheel at one point of the table. */
export const specOf = (duro, rebound, patch, dia) => ({ dia: dia / 1e3, patch: patch / 1e3, lip: 'beveled', duroA: duro, rebound, tail: 0.5 });
/** What the table keeps of it. */
export function one(duro, rebound, patch, dia) { const spec = specOf(duro, rebound, patch, dia), l = liveForm(spec, { built: build(spec, undefined, { solved: false }) }); return { muPeak: l.muPeak, alphaPeakRad: l.alphaPeakRad, cornerStiff: l.cornerStiff, slide10: l.muSlideBase / (1 + 10 / l.speedHalfV), speedHalfV: l.speedHalfV, loadExp: l.loadExp, crr: l.crr }; }
/** The game's copy: the three outputs it reads, under the names bench_wheels.js uses. */
export const gameCopy = (t) => `/* The gear bench's wheel table, as the game reads it (bench_wheels.js). Made by tools/gear-lab/live_wheels.mjs from tools/gear-lab/tables/live_wheels.json: do not edit by hand.
   axes: hardness (A), rebound (0 to 1), contact width (mm), diameter (mm); the last runs fastest. peak: most side force over load; stiff: side force over load per radian near straight; slide: side force over load sliding at 10 m/s. */
export default ${JSON.stringify({ axes: t.axes.map((a) => a.values), peak: t.out.muPeak.data, stiff: t.out.cornerStiff.data, slide: t.out.slide10.data })};
`;

const main = process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop());
if (main) {
  const args = process.argv.slice(2), cmd = args.shift(), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, here = new URL('./tables/', import.meta.url), file = new URL('live_wheels.json', here), part = (k) => new URL(`live_wheels.part${k}.json`, here), game = new URL('../../site/v3/game/skater/bench_wheels_table.js', import.meta.url);
  const total = AXES.reduce((n, a) => n * a.values.length, 1), point = (i) => { const at = []; let r = i; for (let k = AXES.length - 1; k >= 0; k--) { at[k] = AXES[k].values[r % AXES[k].values.length]; r = Math.floor(r / AXES[k].values.length); } return at; };
  const toGame = () => { writeFileSync(game, gameCopy(JSON.parse(readFileSync(file, 'utf8')))); console.log('The game\'s copy is written: site/v3/game/skater/bench_wheels_table.js'); };
  if (cmd === 'make') {
    const [k, n] = String(opt('shard', '0/1')).split('/').map(Number), out = part(k), done = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : {}; let fresh = 0;
    for (let i = k; i < total; i += n) { if (done[i]) continue; done[i] = one(...point(i)); if (++fresh % 10 === 0) writeFileSync(out, JSON.stringify(done)); }
    writeFileSync(out, JSON.stringify(done)); console.log(`shard ${k} of ${n}: ${Object.keys(done).length} wheels, ${fresh} new`);
  } else if (cmd === 'join') {
    const all = {}; for (let k = 0; existsSync(part(k)); k++) Object.assign(all, JSON.parse(readFileSync(part(k), 'utf8'))); const missing = []; for (let i = 0; i < total; i++) if (!all[i]) missing.push(i);
    if (missing.length) { console.error(`${missing.length} of ${total} wheels are missing: run the shards of \`make\` to their end`); process.exit(1); }
    let i = 0; const t = tabulate({ model: 'wheel in the live game\'s form', version: 1, made: { shape: specOf(78, 0.75, 52, 72), load: 233, solved: false }, axes: AXES, units: { muPeak: 'side force over load', alphaPeakRad: 'rad', cornerStiff: 'per rad', slide10: 'side force over load at 10 m/s', speedHalfV: 'm/s', crr: '' } }, () => all[i++]);
    writeFileSync(file, JSON.stringify(t)); console.log(`${total} wheels, written to tables/live_wheels.json. The shard files can go.`); toGame();
  } else if (cmd === 'game') toGame();
  else if (cmd === 'show') {
    const { wheelByRule, compileWheel } = await import('../../site/v3/game/skater/hardware.js'), { BENCH, USUAL } = await import('../../site/v3/game/skater/bench_wheels.js'), was = BENCH.share, share = +opt('share', was), ride = (wheel) => { BENCH.share = share; try { return compileWheel(wheel); } finally { BENCH.share = was; } }, f = (v, n = 2, w = 7) => v.toFixed(n).padStart(w), s10 = (c) => c.muSlideBase / (1 + 10 / c.speedHalfV), deg = 180 / Math.PI;
    const row = (label, o) => { const wheel = { diameter: (o.dia ?? USUAL.dia) / 1e3, contactPatch: (o.patch ?? USUAL.patch) / 1e3, duroA: o.duro ?? USUAL.duro, rebound: o.rebound ?? USUAL.rebound, lipProfile: o.lip ?? 'beveled' }, now = wheelByRule(wheel), next = ride(wheel);
      console.log(`${label.padEnd(38)}${f(now.muPeak)}${f(next.muPeak)}   ${f(s10(now))}${f(s10(next))}   ${f(now.alphaPeakRad * deg, 1)}${f(next.alphaPeakRad * deg, 1)}   ${f(now.cornerStiff, 1)}${f(next.cornerStiff, 1)}`); };
    console.log(`Each pair: by the game's rules alone, then with the bench's differences from the usual wheel mixed in at a share of ${share}${share === was ? ' (as the game rides)' : ''}, inside the range the rules allow a wheel.\n${''.padEnd(38)}  limit            slide, 10 m/s    at, degrees      stiffness`);
    row(`usual: ${USUAL.dia} mm, ${USUAL.patch} mm, ${USUAL.duro}A, ${USUAL.rebound}`, {}); for (const duro of [72, 75, 82, 86, 92]) row(`${duro}A`, { duro }); for (const rebound of [0.4, 0.55, 0.75, 0.9, 0.95]) row(`rebound ${rebound}`, { rebound }); for (const patch of [28, 36, 52, 65, 75]) row(`contact ${patch} mm`, { patch }); for (const dia of [58, 65, 80, 85]) row(`${dia} mm`, { dia });
    row('round lips', { lip: 'round' }); row('square lips', { lip: 'square' }); row('Snakes 75A: 69 mm, 44 mm, 0.88, round', { dia: 69, patch: 44, duro: 75, rebound: 0.88, lip: 'round' }); row('82A of low rebound, same shape', { dia: 69, patch: 44, duro: 82, rebound: 0.6, lip: 'round' }); row('Snakes 82A', { dia: 69, patch: 44, duro: 82, rebound: 0.88, lip: 'round' });
    row('race board: 76 mm, 65 mm, 76A, 0.9', { dia: 76, patch: 65, duro: 76, rebound: 0.9, lip: 'thin_square' }); row('race board 2: 78.5, 68.5 mm, 73.5A, 0.84', { dia: 78.5, patch: 68.5, duro: 73.5, rebound: 0.84, lip: 'square' }); row('single kick: 72 mm, 44 mm, 78A, 0.7', { dia: 72, patch: 44, duro: 78, rebound: 0.7, lip: 'round' }); row('double kick: 70 mm, 48 mm, 78A, 0.68', { dia: 70, patch: 48, duro: 78, rebound: 0.68, lip: 'beveled' });
  } else if (cmd === 'rides') {
    const { measure } = await import('../../site/v3/game/open/rides.js'), { freshBuild } = await import('../../site/v3/game/skater/workshop.js'), { BENCH } = await import('../../site/v3/game/skater/bench_wheels.js');
    const boards = String(opt('boards', 'none,single,double')).split(','), shares = String(opt('shares', '0,0.5,1')).split(',').map(Number), one = (v) => { const a = [].concat(v ?? []).filter(Number.isFinite); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN; }, f = (v, n, w) => (Number.isFinite(v) ? v.toFixed(n) : '-').padStart(w);
    const WHEELS = [['as it is', {}], ['72A', { duro: 72 }], ['75A', { duro: 75 }], ['82A', { duro: 82 }], ['86A', { duro: 86 }], ['92A', { duro: 92 }], ['rebound 40 %', { reb: 40 }], ['rebound 55 %', { reb: 55 }], ['rebound 75 %', { reb: 75 }], ['rebound 95 %', { reb: 95 }], ['72A, rebound 40 %', { duro: 72, reb: 40 }], ['92A, rebound 95 %', { duro: 92, reb: 95 }]];
    console.log(`A 200 lb rider on each start board (none: the race board), one wheel setting changed. share: how much of the bench's word the ride takes (0: the game's rules alone; the game rides at ${BENCH.share}).
${''.padEnd(34)}hardest  slides out at  swipes that  slide      angle   widest  straight  far off    shakes    turn begun at 18 mph  top
${''.padEnd(34)}turn, g  full lean, %   slide, %     slows, g   held    angle   again,ms  balance,%  from mph  m, at deck lean       mph`);
    for (const base of boards) for (const [label, o] of WHEELS) for (const share of shares) { const build = freshBuild(base); Object.assign(build.wheels, o); const was = BENCH.share; BENCH.share = share; let m; try { m = measure({ build, lb: 200 }); } finally { BENCH.share = was; }
      console.log(`${`${base} ${label}`.padEnd(24)}share ${String(share).padEnd(4)}${f(one(m.gripG), 2, 7)}${f(one(m.carveSlidPct), 0, 11)}${f(one(m.slid), 0, 14)}${f(one(m.slowG), 2, 13)}${f(one(m.holdDeg), 0, 9)}${f(one(m.peakDeg), 0, 8)}${f(one(m.backMs), 0, 10)}${f(one(m.lostPct), 0, 10)}${f(one(m.wobbleMph), 0, 11)}${f(one(m.midRadiusM), 1, 9)}${f(one(m.midLeanDeg), 2, 7)}${f(one(m.topMph), 1, 12)}`); }
  } else { console.error('make [--shard k/n], join, game, show [--share 0.5] or rides [--boards none,single,double] [--shares 0,0.5,1]'); process.exit(2); }
}
