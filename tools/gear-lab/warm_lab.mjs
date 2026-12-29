/* A wheel's warmth from slide to slide. Guide: README.md beside this file, "Warmth carried from slide to slide".
     node tools/gear-lab/warm_lab.mjs slide [name] [--speed 10] [--deg 45] [--secs 1.5] [--load 233]   one slide and the seconds after it, beside the live game's own wheel heat (--deg 16 --secs 3: held at the limit instead)
     node tools/gear-lab/warm_lab.mjs again [name] [--rest 3] [--times 4]     the same slide again and again with a rest between
     node tools/gear-lab/warm_lab.mjs roll [name] [--speed 15] [--mins 5]     rolling straight for minutes: how warm the wheel runs and what that does to its grip
     node tools/gear-lab/warm_lab.mjs loop [name ...] [--deg 50] [--secs 1]   into a slide and out again: what it takes to break loose, what it holds sliding, what it hooks up with
     node tools/gear-lab/warm_lab.mjs wheels                                 the reference wheels through one slide, side by side
   A wheel is a name from reference.mjs or a JSON object. */
import { WHEELS } from './reference.mjs';
import { build } from './summary.mjs';
import { sideForce } from './wheel.mjs';
import { ride, slideLoop, gameWarmth, GAME } from './warm.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const V = +opt('speed', NaN), deg = +opt('deg', 45), secs = +opt('secs', 1.5), Fz = +opt('load', 233), rest = +opt('rest', 3), times = +opt('times', 4), mins = +opt('mins', 5), air = +opt('air', 20), [cmd = 'slide', name = 'usual', ...more] = args;
const specOf = (x) => { if (WHEELS[x]) return WHEELS[x]; try { return JSON.parse(x); } catch { console.error(`No wheel "${x}". Known: ${Object.keys(WHEELS).join(', ')}, or a JSON object.`); process.exit(2); } };
const f = (v, n = 1, w = 7) => v.toFixed(n).padStart(w), D = Math.PI / 180;
/* grip with the surface coming in at T: at the limit (the most between 8 and 30 degrees) and sliding at 50 degrees */
const gripAt = (b, speed, T) => ({ limit: Math.max(...[8, 12, 16, 20, 25, 30].map((d) => sideForce(b.w, b.st, b.mu, Fz, d * D, speed, 1, T).muY)), slide: sideForce(b.w, b.st, b.mu, Fz, 50 * D, speed, 1, T).muY });

if (cmd === 'slide') {
  const spec = specOf(name), b = build(spec), v = V || 10, rows = ride(b, [{ secs: 0.5, V: v, deg: 0, Fz }, { secs, V: v, deg, Fz }, { secs: 6, V: v, deg: 0, Fz }], { air }), g = gameWarmth(b.w, rows, { air });
  console.log(`${spec.name ?? name}: ${Fz} N, ${v} m/s, ${deg} degrees for ${secs} s, air and road ${air} C.\n     s  angle  surface  1 mm down  hottest in  side force   friction  of it into  lost inside   game's skin\n                 coming in            the contact  per load   on road W   wheel W    the wheel W`);
  rows.forEach((r, i) => { if (i % (r.t > 0.5 + secs + 1 ? 20 : 4) === 0 || i === rows.length - 1) console.log(`${f(r.t, 1, 6)} ${f(r.deg, 0, 5)} ${f(r.T0, 1, 8)} ${f(r.deep, 1, 9)} ${f(r.hot, 0, 10)} ${f(r.muY, 2, 11)} ${f(r.work, 0, 10)} ${f(r.warm, 0, 9)} ${f(r.bulk, 0, 12)} ${f(g[i].skin, 1, 12)}`); });
  const s = rows.filter((r) => r.deg), first = s[0], last = s.at(-1);
  if (deg > 80) console.log('NOTE: square to its path the wheel is taken to turn at 2 % of its speed, so new urethane keeps coming into the contact. A wheel that stops turning heats one spot (and flat spots); that is not in this model.');
  console.log(`It starts at ${first.muY.toFixed(2)} of the load and ends at ${last.muY.toFixed(2)}: ${(100 * (1 - last.muY / first.muY)).toFixed(0)} % less, with the surface ${(last.T0 - first.T0).toFixed(0)} C warmer as it comes round. The game's skin warmed ${(g[rows.indexOf(last)].skin - air).toFixed(0)} C, which the game counts as ${(100 * GAME.soft * (g[rows.indexOf(last)].skin - air) / GAME.per).toFixed(0)} % less in a slide and ${(100 * GAME.soft * GAME.peakPart * (g[rows.indexOf(last)].skin - air) / GAME.per).toFixed(0)} % at the limit.`);
} else if (cmd === 'again') {
  const spec = specOf(name), b = build(spec), v = V || 10; let start = null;
  console.log(`${spec.name ?? name}: ${Fz} N, ${v} m/s, ${deg} degrees for ${secs} s, then ${rest} s rolling straight, ${times} times.\n slide  surface at its start  side force at start  at end  surface at its end`);
  for (let i = 1; i <= times; i++) { const rows = ride(b, [{ secs, V: v, deg, Fz }, { secs: rest, V: v, deg: 0, Fz }], { air, start }), s = rows.filter((r) => r.deg); start = rows.wheel; console.log(`${f(i, 0, 5)} ${f(s[0].T0, 1, 14)} ${f(s[0].muY, 2, 22)} ${f(s.at(-1).muY, 2, 12)} ${f(s.at(-1).T0, 1, 14)}`); }
} else if (cmd === 'roll') {
  const spec = specOf(name), b = build(spec), v = V || 15, cold = gripAt(b, v, air); let start = null;
  console.log(`${spec.name ?? name}: rolling straight at ${v} m/s under ${Fz} N, air and road ${air} C.\n   min  surface  4 mm down  heat from rolling W   limit   slide`);
  for (let m = 0; m <= mins + 1e-9; m += m < 1 ? 0.5 : 1) { const T = start ? start.entering() : air, g = gripAt(b, v, T); console.log(`${f(m, 1, 6)} ${f(T, 1, 8)} ${f(start ? start.at(0.004) : air, 1, 9)} ${f(start ? start.bulk : 0, 1, 14)} ${f(g.limit, 2, 11)} ${f(g.slide, 2, 7)}`); if (m >= mins) break; const rows = ride(b, [{ secs: (m < 1 ? 0.5 : 1) * 60, V: v, deg: 0, Fz }], { air, start, dt: 0.01, every: 1 }); start = rows.wheel; start.bulk = rows.at(-2).bulk; }
  console.log(`Cold it holds ${cold.limit.toFixed(2)} at the limit and ${cold.slide.toFixed(2)} sliding.`);
} else if (cmd === 'wheels') {
  const v = V || 10; console.log(`One slide: ${Fz} N, ${v} m/s, ${deg} degrees for ${secs} s.\n                                                   side force      surface coming in   into wheel W by   3 s later\n                                                   start    end    at the end, C       surface   inside   surface, C`);
  for (const [k, spec] of Object.entries(WHEELS)) { const b = build(spec), rows = ride(b, [{ secs, V: v, deg, Fz }, { secs: 3, V: v, deg: 0, Fz }], { air }), s = rows.filter((r) => r.deg); console.log(`${(spec.name ?? k).slice(0, 50).padEnd(50)} ${f(s[0].muY, 2, 5)} ${f(s.at(-1).muY, 2, 6)} ${f(s.at(-1).T0, 1, 12)} ${f(s.at(-1).warm, 0, 14)} ${f(s.at(-1).bulk, 0, 8)} ${f(rows.at(-1).T0, 1, 10)}`); }
} else if (cmd === 'loop') {
  const v = V || 10, given = (k) => process.argv.includes(`--${k}`), top = given('deg') ? deg : 50, hold = given('secs') ? secs : 1, names = args.length > 1 ? [name, ...more] : Object.keys(WHEELS);
  console.log(`Into a slide and out again: ${Fz} N, ${v} m/s, up to ${top} degrees in 0.3 s, held ${hold} s, back in 0.5 s.\n                                                    breaks   at    slides        hooks   at   surface   break     hook\n                                                     loose  deg  start   end      up  deg   then C  / slide  / slide`);
  for (const k of names) { const spec = specOf(k), L = slideLoop(build(spec), { top, hold, V: v, Fz, air }); console.log(`${(spec.name ?? k).slice(0, 50).padEnd(50)} ${f(L.breaks.muY, 2, 6)} ${f(L.breaks.deg, 0, 4)} ${f(L.slideStart.muY, 2, 6)} ${f(L.slideEnd.muY, 2, 5)} ${f(L.hooks.muY, 2, 7)} ${f(L.hooks.deg, 0, 4)} ${f(L.hooks.T0, 0, 8)} ${f(L.breaks.muY / L.slideEnd.muY, 2, 8)} ${f(L.hooks.muY / L.slideEnd.muY, 2, 8)}`); }
  console.log('break / slide: how much is lost on letting go, high is icy. hook / slide: how hard it takes hold again, high is a sharp hookup.');
} else { console.error('slide, again, roll, loop or wheels'); process.exit(2); }
