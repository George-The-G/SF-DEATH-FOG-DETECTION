/* The whole board in a steady turn. Guide: README.md beside this file, "The whole board in a turn".
     node tools/gear-lab/board_lab.mjs turn [board] [--lean 5] [--speed 8]     one turn: radius, slip of each end, load on each wheel, what the feet hold
     node tools/gear-lab/board_lab.mjs show [board ...] [--speeds 4,8,14]      each board's handling in a few numbers per speed
     node tools/gear-lab/board_lab.mjs what [board] [--speed 8]                one setting changed at a time: what it does to those numbers
   board: none, single or double (the tuning page's start boards; none is the race board) or a build as JSON. --lb 200 the rider, --share 0.6 of his weight on the front foot, --firm 125 that many N per mm more holding the hangers sideways on their kingpins inside their play, --high 0.9 m from the road to the middle of his weight (0: the turn's drag moves no load forward).
   The first run at a speed works out the wheel's grid, a quarter of a minute. `what` takes 4 minutes on the race board and about 6 on a kick board. How firmly a new hanger is held past its play is the truck's `hold`, and the play its `play` (TRUCK.md): set them in a build's front and rear, as JSON. */
import { boardOf, turn, character } from './board.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';
const args = process.argv.slice(2), cmd = args.shift(), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const lb = +opt('lb', 200), share = +opt('share', 0.6), firm = +opt('firm', 0), high = +opt('high', 0.9), lean = +opt('lean', 5), speed = +opt('speed', 8), speeds = String(opt('speeds', '4,8,14')).split(',').map(Number), DEG = Math.PI / 180, IN = 0.0254;
const f = (v, n = 2, w = 0) => (Number.isFinite(v) ? v.toFixed(n) : '-').padStart(w), deg = (v, n = 1, w = 0) => f(v / DEG, n, w), START = { none: 'race board', single: 'single kick', double: 'double kick' };
const buildOf = (x = 'none') => { if (START[x]) return freshBuild(x); try { return JSON.parse(x); } catch { console.error(`No board "${x}". Known: ${Object.keys(START).join(', ')}, or a build as JSON.`); process.exit(2); } };
const head = (b, name) => `${name}: ${f(b.kg, 1)} kg with the rider, ${f(b.base / IN, 1)} in between the axles, ${f(b.front * 100, 0)} % of the weight on the front truck${b.ends.some((e) => e.fast) ? ', bushings in the fast form' : ''}${b.built.st.solved ? '' : ', wheel not solved in 3D'}`;
const WHY = { grip: 'lets go and runs wide', spin: 'lets go: it spins', bite: 'wheel meets the deck', lift: 'a wheel lifts', rail: 'weight past the rail', lean: 'no limit found' };
const line = (c) => `${f(c.gain, 3, 7)}  ${c.at ? `${deg(c.at.lean, 1, 5)} ${f(c.at.wide, 2, 6)} ${deg(c.at.slip[0], 1, 6)} ${deg(c.at.slip[1], 1, 5)} ${f(c.at.hold, 1, 6)} ${f(c.at.toRail, 2, 6)}` : '    -      -      -     -      -      -'}  ${f(c.most.g, 2, 5)} ${deg(c.most.lean, 1, 5)}  ${c.most.first} ${WHY[c.most.by]}`;
const HEAD = '   g per    for a turn of 0.4 g:                    the most it turns\n   degree   lean   wide   slip f   r   hold  to rail    g   lean  first to give, and how';

if (cmd === 'turn') {
  const name = args[0] ?? 'none', b = boardOf(buildOf(name), { lb, share, firm, high }), t = turn(b, { lean: lean * DEG, V: speed }); console.log(head(b, START[name] ?? 'board'));
  console.log(`${speed} m/s, deck leant ${lean} degrees: ${t.holds ? `it holds. ${f(t.g)} g, radius ${f(t.radius, 1)} m (${f(t.ideal, 1)} m with wheels that do not slip).` : t.spins ? `no steady turn: the rear lets go and the board spins, if the lean is held and nobody steers against it. The numbers below are the state as the rear gives up, at ${f(t.g)} g.` : `no steady turn: the front lets go and runs wide, at ${f(t.g)} g.`}`);
  ['front', 'rear'].forEach((k, i) => console.log(`  ${k.padEnd(5)} steers ${deg(t.steer[i], 1, 5)}, slips ${deg(t.slip[i], 1, 5)}, uses ${f(t.used[i] * 100, 0, 3)} % of its grip; inner wheel ${f(t.wheels[i][0], 0, 4)} N, outer ${f(t.wheels[i][1], 0, 4)} N${t.lifts[i] ? `, the ${t.lifts[i]} wheel lifts` : ''}; ${f(t.bite[i] * 1e3, 1)} mm from wheel to deck`));
  console.log(`  the feet hold ${f(t.hold, 1)} Nm: his weight presses ${f(t.toRail * 100, 0)} % of the way from the middle of the deck to the rail. The turn's drag has moved ${f(t.toFront, 0)} N from the rear wheels to the front.`);
} else if (cmd === 'show') {
  for (const name of args.length ? args : Object.keys(START)) { const b = boardOf(buildOf(name), { lb, share, firm, high }); console.log(`${head(b, START[name] ?? 'board')}\n  m/s ${HEAD.replace(/\n/, '\n      ')}`); for (const V of speeds) console.log(`  ${f(V, 0, 3)} ${line(character(b, V))}`); console.log(''); }
  console.log('wide: the turn\'s radius over the radius with wheels that do not slip. to rail: where his weight presses, 0 the middle of the deck, 1 the rail.');
} else if (cmd === 'what') {
  const name = args[0] ?? 'none', base = buildOf(name), both = (fn) => (q) => ({ ...q, front: fn(q.front, 0), rear: fn(q.rear, 1) }), end = (k, fn) => (q) => ({ ...q, [k]: fn(q[k]) }), wheel = (o) => (q) => ({ ...q, wheels: { ...q.wheels, ...o } }), stack = (d) => (t) => ({ ...t, bs: { ...t.bs, duro: t.bs.duro + d }, rs: { ...t.rs, duro: t.rs.duro + d } });
  /* kind: which base a row is set beside. A changed wheel has no solved shape and changed bushings no solved table, so those rows stand beside a base without them. */
  const rows = [['front truck 5 degrees steeper', end('front', (t) => ({ ...t, angle: t.angle + 5 }))], ['rear truck 5 degrees steeper', end('rear', (t) => ({ ...t, angle: t.angle + 5 }))], ['hangers 20 mm wider', both((t) => ({ ...t, hanger: t.hanger + 20 }))], ['axles 2 in further apart', (q) => ({ ...q, wb: q.wb + 2 })],
    ['1/4 in risers', both((t) => ({ ...t, riser: (t.riser ?? 0) + 2 }))], ['rider 50 lb heavier', (q) => q, { lb: lb + 50 }], ['weight 10 % further back', (q) => q, { share: share - 0.1 }], ['his weight 0.3 m lower (a tuck)', (q) => q, { high: high - 0.3 }], ['3 lb under the deck behind the front truck', (q) => ({ ...q, weights: [...(q.weights ?? []), { lb: 3 }] })],
    ['front bushings 5A harder', end('front', stack(5)), {}, 'fast'], ['rear bushings 5A harder', end('rear', stack(5)), {}, 'fast'], ['rear bushings 5A softer', end('rear', stack(-5)), {}, 'fast'],
    ['wheels 4A harder', wheel({ duro: base.wheels.duro + 4 }), {}, 'wheel'], ['wheels of 15 points less rebound', wheel({ reb: base.wheels.reb - 15 }), {}, 'wheel'], ['wheels 6 mm larger', wheel({ dia: base.wheels.dia + 6 }), {}, 'wheel'], ['contact patch 10 mm narrower', wheel({ patch: base.wheels.patch - 10, width: base.wheels.width - 10 }), {}, 'wheel'], ['core set 30 toward the inner lip', wheel({ core: (base.wheels.core ?? 0) + 30 }), {}, 'wheel'], ['mold skin all over', wheel({ skin: 'mold' }), {}, 'wheel']];
  const how = { plain: {}, fast: { bushings: 'fast' }, wheel: { wheel3d: false } }, bases = {}, baseOf = (kind) => (bases[kind] ||= character(boardOf(base, { lb, share, firm, high, ...how[kind] }), speed));
  console.log(`${START[name] ?? 'board'}, ${lb} lb, ${speed} m/s. One setting changed at a time.\n${''.padEnd(44)}${HEAD.replace(/\n/, `\n${''.padEnd(44)}`)}`);
  let last = null; for (const [label, change, who = {}, kind = 'plain'] of rows) {
    if (kind !== last) { console.log(`${({ plain: 'as it is', fast: 'as it is, bushings in the fast form', wheel: 'as it is, wheel not solved in 3D' })[kind].padEnd(44)}${line(baseOf(kind))}`); last = kind; }
    console.log(`${`  ${label}`.padEnd(44)}${line(character(boardOf(change(base), { lb, share, firm, high, ...who, ...how[kind] }), speed))}`);
  }
} else { console.error('turn, show or what'); process.exit(2); }
