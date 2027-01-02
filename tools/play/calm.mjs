/* The path with the least chaos through a slide. First every moment of one slide is pushed from all sides (site/v3/animations/chaos.js). Then he may carry his body another way, lower or taller and his chest wound further one way or the
   other, chosen anew every 0.2 s under the same thumb: of all those ways the calmest is kept, as long as the board still does the slide that was asked for.
   It rides what the Compare tab of the animations playground shows as "One slide", and prints the sides for its entry in comparisons.js.
     node tools/play/calm.mjs [--mph 29] [--up 0] [--hold 1.5] [--way 1] [--lb 180] [--shape none] [--tune biomech.HEFT.on=1,biomech.HEFT.turns=0] [--keep 12] [--json out.json]
     --may height,chest,lean,feet,arms   what he may choose, height and chest unless you say; feet: his weight over the front foot or the back one
     --tall 0.84   m, how high his middle may be before it costs: knees kept bent, so that his legs can still push. 1: as high as he likes
     --brace even    what the search braces him for: even, pushes from all sides alike; likely, each side by how often and how hard real causes come from there (LIKELY in chaos.js); causes, the real causes themselves, by how often he meets them, and a tenth of even
     --plan out.json    no search, only ride and probe the one in this file
     node tools/play/calm.mjs --many 12 [--keep 8]     that many made-up slides, one line each and the mean */
import { readFileSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { createCompare, RIDES } from '../../site/v3/animations/compare.js';
import { probe, meet, likely, PROBE, NAMES, SEG, carried } from '../../site/v3/animations/chaos.js';
import { createKnocks, OFTEN } from '../../site/v3/animations/knocks.js';
import * as biomech from '../../site/v3/game/skater/biomech.js';
import * as arms from '../../site/v3/game/skater/arms.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i < 0 ? d : process.argv[i + 1]; }, O = { mph: +arg('mph', 29), up: +arg('up', 0), hold: +arg('hold', 1.5), way: +arg('way', 1), lb: +arg('lb', 180), shape: arg('shape', 'none'), keep: +arg('keep', 12) };
if (arg('many')) { // the same slides each time
  let a = 77; const r = (lo, hi) => { a = (a * 48271) % 2147483647; return lo + (hi - lo) * a / 2147483647; }, pass = ['tune', 'keep', 'may', 'tall', 'brace'].flatMap((k) => (arg(k) ? [`--${k}`, arg(k)] : [])); for (let i = 0; i < 9; i++) r(0, 1);
  const jobs = Array.from({ length: +arg('many') }, () => ['--mph', r(20, 38).toFixed(0), '--up', r(-75, 75).toFixed(0), '--hold', r(0.5, 1.5).toFixed(1), '--way', r(0, 1) < 0.5 ? '1' : '-1', '--lb', r(130, 220).toFixed(0), '--shape', r(0, 1) < 0.5 ? 'none' : 'double', ...pass, '--short', '1']), lines = [];
  await Promise.all(Array.from({ length: availableParallelism() }, async () => { while (jobs.length) { const j = jobs.shift(), t = await new Promise((ok, no) => execFile(process.execPath, [process.argv[1], ...j], (e, out) => (e ? no(e) : ok(out)))); lines.push(JSON.parse(t)); console.log(t.trim()); } }));
  const m = (k) => lines.reduce((x, l) => x + l[k], 0) / lines.length; console.log(`chaos on average ${m('before').toFixed(2)} as he rides, ${m('after').toFixed(2)} on the calmest way; the worst moment ${m('peak').toFixed(1)} and ${m('peakAfter').toFixed(1)}`); process.exit(0);
}
for (const t of arg('tune', '').split(',').filter(Boolean)) { const [p, v] = t.split('='), [f, T, k] = p.split('.'), tab = { biomech, arms }[f]?.[T]; if (!tab || !(k in tab)) throw new Error(`no number ${p}`); tab[k] = JSON.parse(v); }
const FROM = 12, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), DEG = 180 / Math.PI, END = Math.round(RIDES.slide.once * 60), CHOICES = [];
const TALL = +arg('tall', 0.84); // m, his middle over the deck: higher than this costs, because on nearly straight legs (0.98) he has nothing left to push with [ASSUMED]
const MAY = arg('may', 'height,chest').split(','), three = (k, d) => (MAY.includes(k) ? [0, -d, d] : [0]); // what he may choose
for (const h of three('height', 0.3)) { for (const w of three('chest', 0.5)) CHOICES.push([h, w, 0, 0, 0, 0]); for (const l of three('lean', 0.15).slice(1)) CHOICES.push([h, 0, l, 0, 0, 0]); for (const f of three('feet', 0.4).slice(1)) CHOICES.push([h, 0, 0, f, 0, 0]); for (const a of three('arms', 0.8).slice(1)) CHOICES.push([h, 0, 0, 0, a, 0], [h, 0, 0, 0, 0, a]); }
const BRACE = arg('brace', 'even'), WEIGH = BRACE === 'likely' ? likely(O.way) : null; let K = null;
const CAUSES = [['rough'], ['crack', -1], ['crack', 1], ['dust'], ['sticky'], ['dip', -1], ['dip', 1], ['side', -1], ['side', 1], ['gust', 1, -Math.PI / 2], ['gust', 1, Math.PI / 2], ['shove', 1, -Math.PI / 2], ['shove', 1, Math.PI / 2]].map(([k, way = 1, turn = Math.PI / 2], _, l) => [k, { hard: 0.6, way, turn }, OFTEN[k] / l.filter((q) => q[0] === k).length]);
/** How calm he is, for the search. */
const calm = (b, asks, i) => { const p = probe(b, asks, i, WEIGH); if (BRACE !== 'causes') return p; const m = meet(b, asks, i, K, CAUSES); return { chaos: 0.9 * m.chaos + 0.1 * p.chaos, falls: m.falls + p.falls }; };
const C = createCompare({}), make = () => { C.load({ id: 'calm', name: '', ride: 'slide', lb: O.lb, shape: O.shape, mph: O.mph, up: O.up, hold: O.hold * 1000, way: O.way, sides: [{ name: 'He' }] }); C.still = true; C.reset(); return C.riders[0].body; };
/** What the thumb asks for, as it was asked of a body that rode it: one a tick. */
function thumb() { make(); const out = []; for (let i = 0; i < END; i++) { C.step(1 / 60 + 1e-7); out.push(C.riders[0].asked); } return out; }
const rec = thumb(), plain = (i) => rec[Math.min(i, END - 1)], other = (c) => (c.some((v) => v) ? (i) => carried(plain(i), { [Math.floor(i / SEG)]: c }, i, O.way) : plain);
/** Rides a plan, one choice a stretch, and probes as it goes. */
function ride(plan, every = 6) { const b = make(), out = []; for (let i = 0; i < END; i++) { const asks = other(plan[Math.floor(i / SEG)] || [0, 0]); if (i % every === 0) { const p = probe(b, asks, i, BRACE === 'even' ? null : likely(O.way)); out.push({ t: +(i / 60).toFixed(2), slide: +(b.sim.s.slide * DEG).toFixed(1), h: +b.sim.bio.s.hCom.toFixed(2), chest: +(b.sim.bio.s.psiUpper * DEG).toFixed(0), chaos: +p.chaos.toFixed(2), worst: +p.worst.toFixed(1), from: NAMES[p.way], falls: p.falls, each: p.each.map((v) => +v.toFixed(1)) }); } b.step(asks(i), {}, () => {}); } return out; }

const t0 = performance.now(), before = ride([]), t1 = performance.now(), ref = []; { const b = make(); for (let i = 0; i < END; i++) { b.step(plain(i), {}, () => {}); ref.push([b.sim.s.slide * DEG, b.sim.s.speed]); } }
// The search: the calmest few ways so far are kept, each goes on in every choice
const PW = PROBE.ways; let ways = [{ plan: [[0, 0, 0, 0, 0, 0]], cost: 0, at: null }], tried = 0; { const b = make(); for (let i = 0; i < FROM; i++) b.step(plain(i), {}, () => {}); ways[0].at = b.save(); }
if (BRACE === 'causes') C.wrap = (w) => { K = createKnocks(w); return K.world; };
const b = make(); if (!WEIGH) PROBE.ways = 4;
const given = arg('plan') && JSON.parse(readFileSync(arg('plan'), 'utf8')).plan; if (given) ways = [{ plan: given }];
for (let i = FROM; i < END && !given; i += SEG) {
  const next = []; for (const w of ways) for (const c of CHOICES) {
    b.load(w.at); const asks = other(c); let off = 0, lost = 0, tall = 0, half = null; for (let k = i; k < Math.min(END, i + SEG); k++) { if (k === i + SEG / 2) half = calm(b, asks, k); b.step(asks(k), {}, () => {}); off += Math.max(0, Math.abs(b.sim.s.slide * DEG - ref[k][0]) - 8) / SEG; const r = b.sim.bio.s; if (Math.max(Math.abs(r.tipLat), Math.abs(r.tipLon)) > 1) lost++; tall += Math.max(0, r.hCom - TALL) / SEG; }
    const p = calm(b, asks, Math.min(END - 1, i + SEG)), last = w.plan[w.plan.length - 1]; tried++;
    next.push({ plan: [...w.plan, c], at: b.save(), cost: w.cost + (p.chaos + (half || p).chaos) / 2 + 10 * (p.falls + (half || p).falls) + 0.5 * off + 2 * lost + 40 * tall + 0.05 * c.reduce((a, v) => a + Math.abs(v), 0) + 0.3 * c.reduce((a, v, j) => a + Math.abs(v - last[j]), 0) });
  }
  next.sort((x, y) => x.cost - y.cost); const seen = {}; ways = next.filter((w) => { const k = w.plan[w.plan.length - 1].join(); return (seen[k] = (seen[k] || 0) + 1) <= 2; }).slice(0, O.keep);
}
PROBE.ways = PW; const plan = ways[0].plan, t2 = performance.now(), after = ride(plan), mean = (l, k) => l.reduce((a, q) => a + q[k], 0) / l.length, top = (l) => l.reduce((a, q) => (q.chaos > a.chaos ? q : a));
if (arg('short')) { console.log(JSON.stringify({ ...O, before: +mean(before, 'chaos').toFixed(2), after: +mean(after, 'chaos').toFixed(2), peak: top(before).chaos, peakAfter: top(after).chaos, plan })); process.exit(0); }
console.log(JSON.stringify(O));
console.log('time  slide  height chest chaos worst from                 | calmest way: slide height chest chaos worst from');
before.forEach((q, i) => { const a = after[i]; if (i % 2 === 0) console.log(`${q.t.toFixed(2)}  ${String(q.slide).padStart(5)}  ${q.h.toFixed(2)}  ${String(q.chest).padStart(4)}  ${q.chaos.toFixed(1).padStart(5)} ${q.worst.toFixed(1).padStart(5)} ${q.from.padEnd(20)} | ${String(a.slide).padStart(5)}  ${a.h.toFixed(2)}  ${String(a.chest).padStart(4)}  ${a.chaos.toFixed(1).padStart(5)} ${a.worst.toFixed(1).padStart(5)} ${a.from}`); });
console.log(`chaos, mean of all moments: ${mean(before, 'chaos').toFixed(2)} as he rides, ${mean(after, 'chaos').toFixed(2)} on the calmest way. Most: ${top(before).chaos.toFixed(1)} at ${top(before).t} s, ${top(after).chaos.toFixed(1)} at ${top(after).t} s`);
console.log(`one slide pushed ${before.length * (PW + 2)} times in ${((t1 - t0) / 1000).toFixed(1)} s; ${tried} stretches tried in ${((t2 - t1) / 1000).toFixed(1)} s`);
const out = arg('json'); if (out) writeFileSync(out, JSON.stringify({ ...O, plan, before, after, names: NAMES }));
console.log(`sides: [{ name: 'As he rides', chaos: ${JSON.stringify(before.map((q) => q.chaos))} }, { name: 'Calmest way', plan: ${JSON.stringify(plan)}, chaos: ${JSON.stringify(after.map((q) => q.chaos))} }]`);
