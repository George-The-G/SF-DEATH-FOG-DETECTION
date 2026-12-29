/* Speed wobble. Guide: README.md beside this file, "Wobble".
     node tools/gear-lab/wobble_lab.mjs show [board]     by speed, forwards and switch: does a shake grow, how fast it swings, and what swings
     node tools/gear-lab/wobble_lab.mjs rider [board]    the same board under other riders: ankles tense or loose, weight forward or back, standing or low
     node tools/gear-lab/wobble_lab.mjs what [board]     one setting changed at a time
   board: none, single or double (the tuning page's start boards; none is the race board) or a build as JSON. --lb 200, --share 0.6, --high 0.9, --speed 15 (for rider and what).
   Cast trucks answer slowly: the first line of single or double takes about a minute. */
import { boardOf } from './board.mjs';
import { wobbleOf, modes, worst, onset, shape, backwards, holdsUpFrom } from './wobble.mjs';
import { partsOf } from './mass.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
const args = process.argv.slice(2), cmd = args.shift(), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, DEG = Math.PI / 180, MPH = 2.23694;
const lb = +opt('lb', 200), share = +opt('share', 0.6), high = +opt('high', 0.9), at = +opt('speed', 15);
const f = (v, n = 2, w = 0) => (v == null || !Number.isFinite(v) ? '-' : v.toFixed(n)).padStart(w), START = { none: 'race board', single: 'single kick', double: 'double kick' };
const buildOf = (x = 'none') => { if (START[x]) return freshBuild(x); try { return JSON.parse(x); } catch { console.error(`No board "${x}". Known: ${Object.keys(START).join(', ')}, or a build as JSON.`); process.exit(2); } };
const name = args[0] ?? 'none', build = buildOf(name), mk = (bd = build, o = {}, w = {}) => wobbleOf(boardOf(bd, { lb, share, high, ...o }), w), title = `${START[name] ?? 'board'}, ${lb} lb, ${Math.round(share * 100)} % over the front foot`;
const where = (o) => (o ? (o.from ? `from ${f(o.V, 0)} m/s or below` : `${f(o.V, 1)} m/s (${f(o.V * MPH, 0)} mph), ${f(o.hz, 1)} a second`) : 'not up to 40 m/s');
const grow = (m) => (m ? `${f(m.grows, 2, 6)} ${f(m.hz, 2, 5)} ${m.grows > 0 ? f(Math.LN2 / m.grows * m.hz, 1, 6) : '     -'}` : '     -     -      -');
const HEAD = 'grows 1/s    hz  swings to double';

if (cmd === 'show') {
  const p = mk(); console.log(`${title}. The rider does nothing: a stiff body on his ankles' own spring (${f(p.ankle.stiff, 0)} Nm per rad, ${f(p.ankle.damp, 0)} Nm s per rad).`);
  console.log('trucks at small swings:   steer per lean   steer per 100 N of side force   held by, Nm/rad   of which bushings   axle under the soles, mm');
  p.ends.forEach((e, i) => console.log(`  ${i ? 'rear ' : 'front'} ${f(e.turn, 2, 21)} ${f(e.give * 100 / DEG, 2, 22)} deg ${f(e.spring, 0, 21)} ${f(e.bush, 0, 18)} ${f(-e.arm * 1e3, 0, 20)}`));
  console.log(`wheels: ${p.stiffAt(10).map((c, i) => f(c / p.ends[i].load, 1)).join(' and ')} times the load per rad of slip, front and rear, at 10 m/s.`);
  for (const [label, q] of [['forwards', p], ['switch', backwards(p)]]) {
    console.log(`\n${label}: holds him up from ${f(holdsUpFrom(q), 1)} m/s. A shake starts to grow at ${where(onset(q))}; doubles within one swing at ${where(onset(q, { per: Math.LN2 }))}.`);
    console.log(`  m/s  mph   the slow shake: ${HEAD}   his lean per deck lean   the board's sideways way, m per degree of deck lean   |   the quick shake: ${HEAD}`);
    for (const V of [3, 5, 8, 10, 12, 15, 20, 25, 30]) { const ms = modes(q, V).filter((m) => m.per != null), a = ms.filter((m) => m.hz < 5)[0] ?? ms[0], bq = ms.filter((m) => m !== a)[0], s = a && shape(q, V, a); console.log(`  ${f(V, 0, 3)} ${f(V * MPH, 0, 4)}   ${''.padEnd(16)}${grow(a)} ${f(s?.rider[0], 2, 20)} ${f(s ? s.sideways[0] * DEG : null, 3, 30)} ${''.padEnd(36)}${grow(bq)}`); }
  }
} else if (cmd === 'rider' || cmd === 'what') {
  const p = mk(), mgh = p.rider.kg * 9.81 * p.rider.high, inner = partsOf(build, {}).d.inner * 1e3, set = (k, o) => ({ ...build, [k]: { ...build[k], ...o } }), bush = (k, d) => set(k, { bs: { ...build[k].bs, duro: build[k].bs.duro + d }, rs: { ...build[k].rs, duro: build[k].rs.duro + d } });
  const riders = [['as he is: ankles as standing still', () => p], ['ankles twice as tense', () => ({ ...p, ankle: { stiff: 2 * mgh, damp: p.ankle.damp } })], ['ankles four times as tense', () => ({ ...p, ankle: { stiff: 4 * mgh, damp: p.ankle.damp } })], ['ankles half as tense', () => ({ ...p, ankle: { stiff: 0.45 * mgh, damp: p.ankle.damp } })], ['ankles damped four times as much', () => ({ ...p, ankle: { stiff: p.ankle.stiff, damp: 4 * p.ankle.damp } })], ['half as tense and damped four times', () => ({ ...p, ankle: { stiff: 0.45 * mgh, damp: 4 * p.ankle.damp } })],
    ['weight 80 % over the front foot', () => mk(build, { share: 0.8 })], ['weight 40 % over the front foot', () => mk(build, { share: 0.4 })], ['low: his middle 0.3 m lower', () => mk(build, { high: high - 0.3 })], ['low, weight forward, loose and damped', () => { const q = mk(build, { high: high - 0.3, share: 0.8 }); return { ...q, ankle: { stiff: 0.45 * q.rider.kg * 9.81 * q.rider.high, damp: 4 * q.ankle.damp } }; }], ['60 lb lighter', () => mk(build, { lb: lb - 60 })], ['60 lb heavier', () => mk(build, { lb: lb + 60 })]];
  const gear = [['as it is', () => p], ['front truck 5 degrees steeper', () => mk(set('front', { angle: build.front.angle + 5 }))], ['front truck 5 degrees flatter', () => mk(set('front', { angle: build.front.angle - 5 }))], ['rear truck 5 degrees steeper', () => mk(set('rear', { angle: build.rear.angle + 5 }))], ['rear truck 5 degrees flatter', () => mk(set('rear', { angle: build.rear.angle - 5 }))], ['wheelbase 3 in longer', () => mk({ ...build, wb: build.wb + 3 })], ['wheelbase 3 in shorter', () => mk({ ...build, wb: build.wb - 3 })],
    ['front bushings 8A harder', () => mk(bush('front', 8))], ['front bushings 8A softer', () => mk(bush('front', -8))], ['rear bushings 8A harder', () => mk(bush('rear', 8))], ['rear bushings 8A softer', () => mk(bush('rear', -8))], ['wheels 6A harder', () => mk(set('wheels', { duro: build.wheels.duro + 6 }), { wheel3d: false })], ['wheels as they are, read without their solved shape', () => mk(build, { wheel3d: false })],
    ['4 lb under the deck behind the front truck', () => mk({ ...build, weights: [{ lb: 4, behind: 4, below: 20 }] })], ['4 lb in the middle', () => mk({ ...build, weights: [{ lb: 4, x: 0, below: 20 }] })], ['4 lb ahead of the rear truck', () => mk({ ...build, weights: [{ lb: 4, x: -(inner - 101.6), below: 20 }] })], ['4 lb in the middle, hung 60 mm under the deck', () => mk({ ...build, weights: [{ lb: 4, x: 0, below: 60 }] })],
    ['wheels twice as stiff sideways (not a setting: how much hangs on the wheel model)', () => ({ ...p, stiffAt: (V) => p.stiffAt(V).map((c) => 2 * c) })], ['wheels half as stiff sideways', () => ({ ...p, stiffAt: (V) => p.stiffAt(V).map((c) => c / 2) })]];
  console.log(`${title}. At ${at} m/s (${f(at * MPH, 0)} mph): how fast the shake grows, its swings a second, and in how many swings it doubles; then the speed at which it starts to grow, and at which it doubles within one swing.`);
  console.log(`${''.padEnd(48)}${HEAD}   starts to grow at                 doubles within a swing at         switch: grows 1/s at ${at} m/s`);
  for (const [label, make] of cmd === 'rider' ? riders : gear) { const q = make(), m = worst(q, at), mb = worst(backwards(q), at); console.log(`${label.padEnd(48).slice(0, 48)}${grow(m)}       ${where(onset(q)).padEnd(34)}${where(onset(q, { per: Math.LN2 })).padEnd(34)}${f(mb?.grows, 2, 6)}`); }
} else { console.error('show, rider or what'); process.exit(2); }
