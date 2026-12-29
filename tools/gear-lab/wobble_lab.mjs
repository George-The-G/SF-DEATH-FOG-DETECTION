/* Speed wobble. Guide: README.md beside this file, "Wobble".
     node tools/gear-lab/wobble_lab.mjs show [board]     by speed, forwards and switch: does a shake grow, how fast it swings, and what swings
     node tools/gear-lab/wobble_lab.mjs rider [board]    the same board under other riders: ankles tense or loose, weight forward or back, standing or low
     node tools/gear-lab/wobble_lab.mjs what [board]     one setting changed at a time
     node tools/gear-lab/wobble_lab.mjs reacts [board] [--late 0.2]   by speed, under a rider who rights himself with his ankles, that many seconds late: with the habits that hold him at walking pace, and the best anyone that late can do
     node tools/gear-lab/wobble_lab.mjs reacts-rider [board], reacts-what [board]   the same two riders on the lists of `rider` and `what` (about 5 seconds a line; `reacts` itself takes 4 minutes)
     node tools/gear-lab/wobble_lab.mjs reacts-tight [board]                          both kingpin nuts tightened by one, two and three turns, under six riders who each keep one way of reacting
   board: none, single or double (the tuning page's start boards; none is the race board) or a build as JSON. --lb 200, --share 0.6, --high 0.9, --speed 15 (for rider and what).
   A run takes about 7 seconds. */
import { boardOf } from './board.mjs';
import { wobbleOf, modes, worst, onset, shape, backwards, holdsUpFrom, grows, best, habit, onsetWith, tooFast } from './wobble.mjs';
import { partsOf } from './mass.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
const args = process.argv.slice(2), cmd = args.shift(), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, DEG = Math.PI / 180, MPH = 2.23694;
const lb = +opt('lb', 200), share = +opt('share', 0.6), high = +opt('high', 0.9), at = +opt('speed', 15), late = +opt('late', 0.2);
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
} else if (cmd === 'reacts') {
  const p = mk(), mgh = p.rider.kg * 9.81 * p.rider.high, h = habit(p, late), o = onsetWith(p, h), sp = (V) => `${f(V, 1)} m/s (${f(V * MPH, 0)} mph)`;
  console.log(`${title}. He rights himself with his ankles, ${late} s late: they push with P times his lean off upright and D times how fast it changes, on him toward upright and on the deck the other way.`);
  console.log(`His habits are what holds him best at walking pace (2 m/s): P ${f(h.P / mgh, 2)} times what his weight asks (m g h, ${f(mgh, 0)} Nm per rad), D ${f(h.D, 0)} Nm s per rad. Kept at every speed, a shake grows ${o ? (o.from ? 'from 2 m/s or below' : `from ${sp(o.V)}`) : 'at no speed up to 40 m/s'}.`);
  console.log('  m/s  mph   passenger   with his habits   the best a rider that late can do      (grows, 1/s: below 0 it dies out)\n                                           grows    P, times m g h    D');
  for (const V of [2, 3, 5, 8, 10, 12, 15, 20, 25, 30]) { const q = best(p, V, late); console.log(`  ${f(V, 0, 3)} ${f(V * MPH, 0, 4)} ${f(worst(p, V)?.grows ?? grows(p, V, { P: 0, D: 0, tau: late }), 2, 11)} ${f(grows(p, V, h), 2, 17)} ${f(q.grows, 2, 11)} ${f(q.P / mgh, 2, 13)} ${f(q.D, 0, 9)}`); }
  for (const tau of [0.1, 0.2, 0.3, 0.4]) { const V = tooFast(p, tau); console.log(`Reacting ${tau} s late, ${V == null ? 'a rider can hold it at every speed up to 40 m/s' : `no way was found to hold it above ${sp(V)}`}.`); }
} else if (['rider', 'what', 'reacts-rider', 'reacts-what'].includes(cmd)) {
  const p = mk(), mgh = p.rider.kg * 9.81 * p.rider.high, inner = partsOf(build, {}).d.inner * 1e3, set = (k, o) => ({ ...build, [k]: { ...build[k], ...o } }), bush = (k, d) => set(k, { bs: { ...build[k].bs, duro: build[k].bs.duro + d }, rs: { ...build[k].rs, duro: build[k].rs.duro + d } });
  const riders = [['as he is: ankles as standing still', () => p], ['ankles twice as tense', () => ({ ...p, ankle: { stiff: 2 * mgh, damp: p.ankle.damp } })], ['ankles four times as tense', () => ({ ...p, ankle: { stiff: 4 * mgh, damp: p.ankle.damp } })], ['ankles half as tense', () => ({ ...p, ankle: { stiff: 0.45 * mgh, damp: p.ankle.damp } })], ['ankles damped four times as much', () => ({ ...p, ankle: { stiff: p.ankle.stiff, damp: 4 * p.ankle.damp } })], ['half as tense and damped four times', () => ({ ...p, ankle: { stiff: 0.45 * mgh, damp: 4 * p.ankle.damp } })],
    ['weight 80 % over the front foot', () => mk(build, { share: 0.8 })], ['weight 40 % over the front foot', () => mk(build, { share: 0.4 })], ['low: his middle 0.3 m lower', () => mk(build, { high: high - 0.3 })], ['low, weight forward, loose and damped', () => { const q = mk(build, { high: high - 0.3, share: 0.8 }); return { ...q, ankle: { stiff: 0.45 * q.rider.kg * 9.81 * q.rider.high, damp: 4 * q.ankle.damp } }; }], ['60 lb lighter', () => mk(build, { lb: lb - 60 })], ['60 lb heavier', () => mk(build, { lb: lb + 60 })]];
  const gear = [['as it is', () => p], ['front truck 5 degrees steeper', () => mk(set('front', { angle: build.front.angle + 5 }))], ['front truck 5 degrees flatter', () => mk(set('front', { angle: build.front.angle - 5 }))], ['rear truck 5 degrees steeper', () => mk(set('rear', { angle: build.rear.angle + 5 }))], ['rear truck 5 degrees flatter', () => mk(set('rear', { angle: build.rear.angle - 5 }))], ['wheelbase 3 in longer', () => mk({ ...build, wb: build.wb + 3 })], ['wheelbase 3 in shorter', () => mk({ ...build, wb: build.wb - 3 })],
    ['front bushings 8A harder', () => mk(bush('front', 8))], ['front bushings 8A softer', () => mk(bush('front', -8))], ['rear bushings 8A harder', () => mk(bush('rear', 8))], ['rear bushings 8A softer', () => mk(bush('rear', -8))], ['wheels 6A harder', () => mk(set('wheels', { duro: build.wheels.duro + 6 }), { wheel3d: false })], ['wheels as they are, read without their solved shape', () => mk(build, { wheel3d: false })],
    ['4 lb under the deck behind the front truck', () => mk({ ...build, weights: [{ lb: 4, behind: 4, below: 20 }] })], ['4 lb in the middle', () => mk({ ...build, weights: [{ lb: 4, x: 0, below: 20 }] })], ['4 lb ahead of the rear truck', () => mk({ ...build, weights: [{ lb: 4, x: -(inner - 101.6), below: 20 }] })], ['4 lb in the middle, hung 60 mm under the deck', () => mk({ ...build, weights: [{ lb: 4, x: 0, below: 60 }] })],
    ['wheels twice as stiff sideways (not a setting: how much hangs on the wheel model)', () => ({ ...p, stiffAt: (V) => p.stiffAt(V).map((c) => 2 * c) })], ['wheels half as stiff sideways', () => ({ ...p, stiffAt: (V) => p.stiffAt(V).map((c) => c / 2) })]];
  if (cmd.startsWith('reacts')) {
    console.log(`${title}. Under a rider who rights himself with his ankles, ${late} s late. Passenger: how fast the shake grows at ${at} m/s, 1/s. Habits: with what holds him best at walking pace, kept at every speed. Best: what the best reaction found that late leaves at ${at} and at 25 m/s (below 0 it dies out).`);
    console.log(`${''.padEnd(48)}passenger   habits: grows from, m/s   at ${at} m/s   best: at ${at} m/s   at 25 m/s`);
    for (const [label, make] of cmd === 'reacts-rider' ? riders : gear) { const q = make(), h = habit(q, late), o = onsetWith(q, h); console.log(`${label.padEnd(48).slice(0, 48)}${f(worst(q, at)?.grows, 2, 9)} ${f(o ? o.V : null, 1, 24)} ${f(grows(q, at, h), 2, 11)} ${f(best(q, at, late).grows, 2, 17)} ${f(best(q, 25, late).grows, 2, 11)}`); }
    process.exit(0);
  }
  console.log(`${title}. At ${at} m/s (${f(at * MPH, 0)} mph): how fast the shake grows, its swings a second, and in how many swings it doubles; then the speed at which it starts to grow, and at which it doubles within one swing.`);
  console.log(`${''.padEnd(48)}${HEAD}   starts to grow at                 doubles within a swing at         switch: grows 1/s at ${at} m/s`);
  for (const [label, make] of cmd === 'rider' ? riders : gear) { const q = make(), m = worst(q, at), mb = worst(backwards(q), at); console.log(`${label.padEnd(48).slice(0, 48)}${grow(m)}       ${where(onset(q)).padEnd(34)}${where(onset(q, { per: Math.LN2 })).padEnd(34)}${f(mb?.grows, 2, 6)}`); }
} else if (cmd === 'reacts-tight') {
  /* Riders who keep one way of reacting, whatever the board: [P as a share of m g h, D in Nm s per rad, seconds late]. The first four are mild, the fifth is the walking-pace habit of the race board, the sixth a strong one. */
  const FIXED = [[0.1, 20, 0.1], [0.1, 20, 0.2], [0.2, 50, 0.1], [0.2, 50, 0.2], [0.19, 166, 0.2], [0.5, 100, 0.15]], tight = (n) => ({ ...build, front: { ...build.front, nut: build.front.nut + n }, rear: { ...build.rear, nut: build.rear.nut + n } });
  console.log(`${title}. Both kingpin nuts tightened, under riders who each keep one way of reacting. For each rider: the speed from which a shake grows, m/s, and how fast it grows at 8 and at 15 m/s, 1/s.`);
  console.log(`${''.padEnd(22)}bushings' spring   passenger           ${FIXED.map(([P, D, tau]) => `P ${P} D ${D}, ${tau} s`.padEnd(24)).join('')}`);
  for (const n of [0, 8, 16, 24]) { const q = mk(tight(n)), mgh = q.rider.kg * 9.81 * q.rider.high, o = onset(q);
    console.log(`${(n ? `${n / 8} turn${n > 8 ? 's' : ''} tighter` : 'as it is').padEnd(22)}${q.ends.map((e) => f(e.bush, 0)).join(' + ').padEnd(19)}${`${f(o ? o.V : null, 1)}  ${f(worst(q, 8)?.grows, 2)}  ${f(worst(q, 15)?.grows, 2)}`.padEnd(20)}${FIXED.map(([P, D, tau]) => { const r = { P: P * mgh, D, tau }, w = onsetWith(q, r); return `${w ? (w.from ? 'start' : f(w.V, 1)) : '-'}  ${f(grows(q, 8, r), 2)}  ${f(grows(q, 15, r), 2)}`.padEnd(24); }).join('')}`); }
} else { console.error('show, rider, what, reacts, reacts-rider, reacts-what or reacts-tight'); process.exit(2); }
