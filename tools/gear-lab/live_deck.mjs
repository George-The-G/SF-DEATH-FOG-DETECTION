/* The deck's tables that the game rides on (site/v3/game/skater/deck_ride_table.js), worked out by the deck and foot models.
     node tools/gear-lab/live_deck.mjs make            work them out anew, about a minute on 4 cores, and write the file
     node tools/gear-lab/live_deck.mjs check           the tables read by the game beside the models themselves, on decks between the grid's points
   sag: how much steeper each truck gets for a newton on a foot (deck.mjs). hold, twist: what a foot passes on sideways and by turning, over the weight on it (foot.mjs), the average over a few widths and places, because single answers jump by some hundredths.
   Guide: DECK.md, "What the game takes". */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { onTrucks, answer } from './deck.mjs';
import { footOn } from './foot.mjs';

const IN = 0.0254, here = fileURLToPath(import.meta.url), OUT = new URL('../../site/v3/game/skater/deck_ride_table.js', import.meta.url), flat = (o) => Object.values(o);
/** stiff %, wb in, concave mm, width in, at: m from the middle between the trucks to the foot, wherever he can ride it (STAND in workshop.js). */
export const SAG = { stiff: [0, 25, 50, 75, 100], wb: [15, 18, 21, 24.5, 28], concave: [0, 8, 16, 25], width: [7.5, 10.5], at: [0.19, 0.24, 0.29, 0.33] };
export const HOLD = { contour: ['radial', 'tub', 'w'], concave: [0, 5, 10, 15, 20, 25] };
const plain = (o) => ({ shape: 'none', length: (o.wb ?? 21) + 9, contour: 'radial', ...o });
/** Microradians steeper per newton: [front foot: front truck, rear truck; back foot: the same]. */
export function sagOf(build, at) { const on = onTrucks(build), a = answer(on, Array.isArray(at) ? at : [at, -at]); return a.down.flatMap((q) => q.tilt.map((v) => v * 1e6)); }
const mean = (a) => a.reduce((n, v) => n + v, 0) / a.length;
function holdOf(contour, concave) {
  const out = [0, 1].map(() => ({ hold: [], twist: [] }));
  for (const width of [8.5, 9.25, 10]) for (const at of [0.22, 0.29]) { const { d } = onTrucks(plain({ width, wb: 22, stiff: 70, concave, contour })); for (const k of [0, 1]) { const f = footOn(d, k ? -at : at, k); for (const way of [-1, 1]) { const c = f.carry(0, way), t = f.twist({ way }); if (c) out[k].hold.push(c.hold); if (t) out[k].twist.push(t.hold); } } }
  return out.flatMap((q) => [mean(q.hold), mean(q.twist)]);
}
if (!isMainThread) parentPort.on('message', (q) => parentPort.postMessage({ i: q.i, v: q.hold ? holdOf(...q.hold) : SAG.at.map((at) => sagOf(plain(q.build), at)) }));
else if (process.argv[2] === 'make') {
  const jobs = []; for (const stiff of SAG.stiff) for (const wb of SAG.wb) for (const concave of SAG.concave) for (const width of SAG.width) jobs.push({ build: { stiff, wb, concave, width } }); const sags = jobs.length; for (const c of HOLD.contour) for (const m of HOLD.concave) jobs.push({ hold: [c, m] });
  const got = new Array(jobs.length); let next = 0, left = jobs.length; await new Promise((done, fail) => { for (let n = 0; n < availableParallelism(); n++) { const w = new Worker(here), go = () => (next < jobs.length ? w.postMessage({ i: next, ...jobs[next++] }) : w.terminate()); w.on('error', fail).on('message', ({ i, v }) => { got[i] = v; if (!--left) done(); go(); }); go(); } });
  const row = (a, n) => JSON.stringify(a.map((v) => +v.toFixed(n))), sag = got.slice(0, sags).flat(2), h = got.slice(sags);
  writeFileSync(OUT, `/* Made by tools/gear-lab/live_deck.mjs from the deck and foot models. Don't edit: run it again.
   sag: microradians each truck gets steeper per newton on a foot. In the order of axes, the last running quickest; each point has four: front foot on the front and the rear truck, back foot on the front and the rear truck.
   hold: sideways force a foot passes on over the weight on it; twist: m, turning force over that weight. By contour, over concave, front foot then back foot. */
export default {
  axes: ${JSON.stringify(flat(SAG))}, sag: ${row(sag, 1)},
  concave: ${JSON.stringify(HOLD.concave)},
  hold: { ${HOLD.contour.map((c, i) => `${c}: [${[0, 2].map((k) => row(HOLD.concave.map((_, j) => h[i * 6 + j][k]), 3)).join(', ')}]`).join(', ')} },
  twist: { ${HOLD.contour.map((c, i) => `${c}: [${[1, 3].map((k) => row(HOLD.concave.map((_, j) => h[i * 6 + j][k]), 4)).join(', ')}]`).join(', ')} },
};
`);
} else if (process.argv[2] === 'check') {
  const R = await import('../../site/v3/game/skater/deck_ride.js'), f1 = (v) => v.toFixed(2).padStart(6), deg = 200 * 4.448 * 180 / Math.PI * 1e-6; // 200 lb on that one foot
  console.log('Degrees steeper with 200 lb on one foot, the table and the model: front foot on the front truck, on the rear one, back foot on the front one, on the rear one');
  for (const [stiff, wb, concave, width, at] of [[60, 23, 13, 9, 0.26], [40, 19.5, 4, 8, 0.21], [85, 26, 20, 10, 0.31], [10, 22, 12, 8.5, 0.25], [70, 17, 10, 9.5, 0.22]]) {
    const b = plain({ stiff, wb, concave, width }), m = sagOf(b, at), t = [0, 1].flatMap((k) => [0, 1].map((q) => R.sagOf(b, k, at, q) * 1e6)); console.log(`  stiffness ${stiff}, ${wb} in, concave ${concave}, ${width} in wide, foot ${at} m out`.padEnd(66), t.map((v, i) => `${f1(v * deg)} /${f1(m[i] * deg)}`).join('  '));
  }
  console.log('Side force a foot passes on over its weight, the table and the model: front, back'); for (const [c, d] of [['radial', 13], ['tub', 7.5], ['w', 17]]) { const m = holdOf(c, d); console.log(`  ${c} ${d}`.padEnd(66), [0, 1].map((k) => `${f1(R.holdOf(c, d, k).hold)} /${f1(m[2 * k])}`).join('  ')); }
}
