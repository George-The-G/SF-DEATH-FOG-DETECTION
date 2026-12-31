/* The deck part of the gear test bench. Guide: DECK.md beside this file.
     node tools/gear-lab/decklab.mjs decks                         reference decks side by side
     node tools/gear-lab/decklab.mjs deck <name | '{"concave":16,...}'>   one deck with the feet on it, all there is to say
     node tools/gear-lab/decklab.mjs sweep <setting> <v1,v2,...>   one setting from low to high, all else left alone (also footF, footR)
     node tools/gear-lab/decklab.mjs check                         does it do what is said of decks?
     node tools/gear-lab/decklab.mjs live                          twist stiffness beside what the live game takes for the same Stiffness
     node tools/gear-lab/decklab.mjs table <name> --out <file>     both tables of a deck, in the shared form
   [--of name] [--weight N] [--share 0..1 on the front foot] [--mu grip] [--fine 2] */
import { writeFileSync } from 'node:fs';
import { DECKS, SAID } from './decks.mjs';
import { stance, leans, deckTable, footTable } from './stance.mjs';
import { twistOf } from '../../site/v3/game/skater/deck_ride.js';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args.splice(i, 2)[1]; };
const of = opt('of', 'usual'), o = { weight: +opt('weight', 890), share: +opt('share', 0.6), mu: +opt('mu', 1.1), fine: +opt('fine', 1) }, out = opt('out', ''), [cmd = 'decks', a, b] = args;
const buildOf = (x) => DECKS[x] ?? { ...DECKS.usual, name: x, ...JSON.parse(x) }, f = (v, d = 1, w = 7) => v.toFixed(d).padStart(w), DEG = 180 / Math.PI;
const COLS = [['kg', (s) => f(s.mass, 2)], ['high F', (s) => f(s.heights[0])], ['high R', (s) => f(s.heights[1])], ['sink F', (s) => f(s.sink[0])], ['sink R', (s) => f(s.sink[1])], ['steep F', (s) => f(s.steeper[0])], ['steep R', (s) => f(s.steeper[1])], ['twist', (s) => f(s.torsion, 0)], ['front %', (s) => f(s.front * 100, 0)], ['F to F', (s) => f(s.to[0][0], 2)], ['R to R', (s) => f(s.to[1][1], 2)], ['lean F', (s) => f(s.lean[0], 0)], ['lean R', (s) => f(s.lean[1], 0)], ['flat F', (s) => f(s.feet[0].flat, 2)], ['toe F', (s) => f(s.feet[0].toeward, 2)], ['heel F', (s) => f(s.feet[0].heelward, 2)], ['flat R', (s) => f(s.feet[1].flat, 2)], ['toe R', (s) => f(s.feet[1].toeward, 2)], ['heel R', (s) => f(s.feet[1].heelward, 2)], ['kick', (s) => f(s.kick, 2)]];
const head = (n) => ''.padEnd(n) + COLS.map(([k]) => k.padStart(8)).join(''), row = (s) => COLS.map(([, g]) => g(s).padStart(8)).join('');
const KEY = `\nF front, R rear. high: top of the deck over the axles under him, mm. sink: how far it gave, mm. steep: how much steeper that truck stands, by shape and load, degrees. twist: Nm per radian between the trucks.\nfront %: of the weight on the front truck. F to F: share of the front foot's lean that reaches the front truck. lean: the most each foot can lean the deck with, Nm.\nflat, toe, heel: the most side force that foot holds over its weight, however far it moves for it, pressed evenly, or pressed on toes or heels and pushed that way. kick: turning force the feet can pass on, over his weight, m.`;

if (cmd === 'decks') { console.log(head(46)); for (const d of Object.values(DECKS)) console.log(d.name.padEnd(46) + row(stance(d, o))); console.log(KEY); }
else if (cmd === 'sweep') { console.log(head(12)); for (const v of b.split(',')) console.log(v.padEnd(12) + row(stance({ ...buildOf(of), [a]: Number.isNaN(+v) ? v : +v }, o))); console.log(KEY); }
else if (cmd === 'deck') { const d = buildOf(a), s = stance(d, o); console.log(`${d.name}\n${head(0)}\n${row(s)}\n${KEY}\n`); s.feet.forEach((q, k) => console.log(`${k ? 'back ' : 'front'} foot: presses ${f(q.toe * 1e3, 0, 3)} mm to the toes, ${f(q.heel * 1e3, 0, 3)} mm to the heels; holds ${f(q.ahead, 2, 4)} toward the nose, ${f(q.behind, 2, 4)} toward the tail; turns with ${f(q.twist * 1e3, 0, 3)} mm of its weight; gives ${f(q.play * 1e3, 1, 3)} mm before it carries 0.7 and ${f(q.moves * 1e3, 0, 2)} mm to its limit`));
  console.log(`\nwheelbase ${s.longer >= 0 ? 'grows' : 'shrinks'} by ${Math.abs(s.longer).toFixed(1)} mm under him\n20 Nm of lean from the front foot alone, by how firm each truck's bushings are:`); for (const k of [50, 100, 200]) { const [x, y] = leans(s.a, [20, 0], k, k); console.log(`${String(k).padStart(5)} Nm/rad: front truck leans ${f(x * DEG, 1, 4)} degrees, rear ${f(y * DEG, 1, 4)}`); } }
else if (cmd === 'check') { const seen = new Map(), s = (d) => { const k = JSON.stringify(d); if (!seen.has(k)) seen.set(k, stance(d, o)); return seen.get(k); }; let bad = 0; for (const r of SAID) { const ok = r.ask(s); if (!ok) bad++; console.log(`${ok ? 'holds ' : 'NOT SO'}  ${r.says}  (${r.from})`); } console.log(`\n${SAID.length - bad} of ${SAID.length} hold.`); }
else if (cmd === 'live') { console.log('stiffness   bench  game now   Nm/rad'); for (const v of [0, 25, 50, 70, 100]) console.log(`${f(v, 0, 7)} %${f(stance({ ...buildOf(of), layup: undefined, stiff: v }, { ...o, feet: false }).torsion, 0, 9)}${f(twistOf({ stiff: v, wb: buildOf(of).wb, width: buildOf(of).width }), 0, 10)}`); }
else if (cmd === 'table') { const d = buildOf(a), t = { deck: deckTable(d), foot: footTable(d, { mu: o.mu }) }; if (out) writeFileSync(out, JSON.stringify(t)); console.log(`${t.deck.out.sinkFF.data.length} and ${t.foot.out.twist.data.length} points${out ? `, written to ${out}` : ''}`); }
else { console.error('decks, deck, sweep, check, live or table'); process.exitCode = 2; }
