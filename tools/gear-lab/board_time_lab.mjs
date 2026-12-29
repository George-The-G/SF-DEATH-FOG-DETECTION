/* The whole board in time. Guide: README.md beside this file, "The whole board in time".
     node tools/gear-lab/board_time_lab.mjs answer [board] [--speed 8] [--lean 1]          how quickly it answers a lean
     node tools/gear-lab/board_time_lab.mjs slide [board] [--speed 10] [--deg 60] [--secs 1] [--into 0.3] [--stiff 400] [--most 120] [--body 0]  twisted out into a slide, held, let back: the numbers
     node tools/gear-lab/board_time_lab.mjs trace [board] [--speed 10] [--deg 60] [--secs 1]  the same slide, every 0.05 s
     node tools/gear-lab/board_time_lab.mjs wheels [board] [--speed 10]                     that slide on the same board with other urethane
   board: none, single or double (the tuning page's start boards; none is the race board) or a build as JSON. --lb 200, --share 0.6, --high 0.9, --wheel '{"duro":82}' changes the board's wheels (such a wheel has no solved shape and is read without one).
   The first run works out the trucks' grid and the wheel's at five speeds: about a minute and a half on the race board, several minutes with cast trucks. */
import { boardOf } from './board.mjs';
import { SLIDE, truckTables, rider, wheelsOver, answer, slide } from './board_time.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
const args = process.argv.slice(2), cmd = args.shift(), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; }, DEG = Math.PI / 180;
const lb = +opt('lb', 200), share = +opt('share', 0.6), high = +opt('high', 0.9), speed = opt('speed'), lean = +opt('lean', 1), top = +opt('deg', 60), secs = +opt('secs', 1), other = opt('wheel'), into = +opt('into', 0.3), hand = { stiff: +opt('stiff', 400), damp: 25, most: +opt('most', 120) }, bodySpin = +opt('body', 0);
const f = (v, n = 2, w = 0) => (v == null || !Number.isFinite(v) ? '-' : v.toFixed(n)).padStart(w), START = { none: 'race board', single: 'single kick', double: 'double kick' };
const buildOf = (x = 'none') => { if (START[x]) return freshBuild(x); try { return JSON.parse(x); } catch { console.error(`No board "${x}". Known: ${Object.keys(START).join(', ')}, or a build as JSON.`); process.exit(2); } };
const made = (build, change) => { const q = change ? { ...build, wheels: { ...build.wheels, ...change } } : build, b = boardOf(q, { lb, share, high, grid: SLIDE, wheel3d: !change }); return { b, who: rider(b, { bodySpin }), trucks: truckTables(b), wheel: wheelsOver(b) }; };
const name = args[0] ?? 'none', build = buildOf(name), change = other ? JSON.parse(other) : null, title = `${START[name] ?? 'board'}${change ? `, wheels changed: ${other}` : ''}, ${lb} lb`;
const HEAD = '                           twist, Nm                 brakes, g      speed   hooks up            back\n                           breaks  catches  holds    start   end    lost    most g   g per s    in s', line = (s) => `${f(s.breaks, 0, 6)} ${f(s.catches, 0, 8)} ${f(s.holds, 1, 6)}   ${f(s.brake[0], 2, 6)} ${f(s.brake[1], 2, 5)} ${f(s.lost, 1, 7)} ${f(s.hooks, 2, 9)} ${f(s.snap, 1, 9)} ${f(s.back, 2, 8)}`;
const NOTE = 'breaks: the most twist to get it out. catches: the most he holds it back with once it swings out by itself. holds: his twist while it slides.\nhooks up: the most sideways pull as it comes back, and how fast that pull builds.';

if (cmd === 'answer') {
  const m = made(build, change), V = +(speed ?? 8), a = answer(m.b, m.who, { V, lean: lean * DEG, trucks: m.trucks, wheel: m.wheel });
  console.log(`${title}, ${V} m/s, the deck leant to ${lean} degrees within 0.1 s:`); console.log(a.g == null ? (a.spins ? '  it does not settle: the rear lets go and the board goes sideways.' : '  it does not settle within the ride.') : `  it settles on ${f(a.g, 3)} g, is at 90 % of that after ${f(a.rise)} s, and turns at most ${f(a.over, 2)} times as hard on the way.`);
} else if (cmd === 'slide' || cmd === 'trace') {
  const m = made(build, change), V = +(speed ?? 10), s = slide(m.b, m.who, { V, top: top * DEG, hold: secs, into, hand, trucks: m.trucks, wheel: m.wheel });
  console.log(`${title}: from ${V} m/s twisted out to ${top} degrees in ${into} s, held ${secs} s, let back in 0.4 s. It reached ${f(s.reached / DEG, 0)} degrees.`);
  if (cmd === 'slide') { console.log(HEAD); console.log(`${''.padEnd(26)}${line(s)}`); console.log(NOTE); console.log(`His own body, free to turn, would have been turned back ${f(s.turned[0] / DEG, 0)} degrees by that twist when the board is out and ${f(s.turned[1] / DEG, 0)} by the end of the hold: a twist alone is not how a slide is started or held.`); }
  else { console.log('     t    m/s   angle   twist   across g   along g   slip front   rear   side force over load, front   rear'); for (const r of s.rows.filter((_, i) => i % 5 === 0)) console.log(`${f(r.t, 2, 6)} ${f(r.V, 2, 6)} ${f(r.angle / DEG, 1, 7)} ${f(r.twist, 1, 7)} ${f(r.across, 2, 10)} ${f(r.along, 2, 9)} ${f(r.slip[0] / DEG, 1, 12)} ${f(r.slip[1] / DEG, 1, 6)} ${f(r.used[0], 2, 29)} ${f(r.used[1], 2, 6)}`); }
} else if (cmd === 'wheels') {
  const V = +(speed ?? 10), list = [['as it is', null], ['6A harder', { duro: build.wheels.duro + 6 }], ['30 points less rebound', { reb: build.wheels.reb - 30 }], ['6A harder and 30 points less rebound', { duro: build.wheels.duro + 6, reb: build.wheels.reb - 30 }], ['mold skin all over', { skin: 'mold' }]];
  console.log(`${START[name] ?? 'board'}, ${lb} lb: from ${V} m/s twisted out to ${top} degrees in ${into} s, held ${secs} s, let back in 0.4 s. Every wheel here is read without a solved shape, the first too, so that they can be set side by side.\n${HEAD}`);
  for (const [label, o] of list) { const m = made(build, o ?? {}), s = slide(m.b, m.who, { V, top: top * DEG, hold: secs, into, hand, trucks: m.trucks, wheel: m.wheel }); console.log(`${label.padEnd(26).slice(0, 26)}${line(s)}`); }
  console.log(NOTE);
} else { console.error('answer, slide, trace or wheels'); process.exit(2); }
