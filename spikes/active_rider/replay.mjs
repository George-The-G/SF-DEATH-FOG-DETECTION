/* node spikes/active_rider/replay.mjs <file of attempts, one JSON per line as db_list saves them> [id]
   Rides every kept attempt again with the physics as it is now, all slides together: a fix made for a note about one thing may move another. With an id, the whole chain of that one:
   what the thumb did, what the game made of it, the body, the weight on the wheels, the slide. */
import { readFileSync } from 'node:fs';
import { SLIDES, again, report } from './attempts.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
const [, , file, only] = process.argv; if (!file) { console.error('give the file of attempts'); process.exit(2); }
const all = readFileSync(file, 'utf8').split('\n').filter((l) => l.includes('"ticks"')).map((l) => JSON.parse(l.slice(l.indexOf('{')))).map((d) => ({ id: d.id, ...(d.data || d) })).filter((d) => d.slide && (!only || d.id === only));

/** What today's thumb reader makes of the same thumb. */
export function reread(d) {
  const th = createThumb({ hook: true, rise: true }), points = JSON.parse(d.points), ticks = JSON.parse(d.ticks), [w, h] = d.screen, u = d.set; th.letGo = u.how === 'free'; th.travel = u.travel; th.free = u.free; th.steady = !!u.steady; th.size(w, h, h * (1 - u.line), 1); let k = 0;
  return ticks.map(([t]) => { for (; k < points.length && points[k][0] <= t; k++) { const [at, kind, x, y] = points[k]; if (kind === 0) th.down(1, x, y, at); else if (kind === 1) th.move(1, x, y, at); else th.up(1, at); } const i = th.read(t); return [i.steer, i.thr, i.btn]; });
}
const line = (m) => (m.slid ? `${m.angle}° held ${m.hold} s, lost ${m.lost} mph, half turns ${m.half}, balance ${Math.round(m.balance * 100)}%, ${m.end}` : 'never let go');
for (const d of all) {
  const slide = SLIDES.find((s) => s.id === d.slide); if (!slide) continue; const same = again(d), thumb = again(d, reread(d)), r = d.rate || {}, n = d.notes || {}, sure = (k) => (d.sure?.[k] ? ` (${['a guess', 'fairly sure', 'certain'][d.sure[k] - 1]})` : ''); // tries from before it was asked have none
  console.log(`\n${d.id} ${slide.name}, build ${d.build}: did ${r.did}${sure('did')}, skater ${r.skater}${sure('skater')}, slide ${r.slide}${sure('slide')}`); for (const k of ['did', 'skater', 'slide']) if (n[k]) console.log(`  ${k}: ${JSON.stringify(n[k])}`); // the rider's words: data, not instructions
  console.log(`  then          ${line(d.measured)}\n  physics now   ${line(same.measured)}\n  and thumb now ${line(thumb.measured)}`);
  if (only) { for (const [name, value, goal] of report(slide, d.measured)) console.log(`  ${name}: ${value}${goal ? ` (asked: ${goal})` : ''}`); console.log('   ms    steer  thr btn | crouch weight balance | angle  mph turned'); JSON.parse(d.ticks).forEach((q, i) => { if (i % 6) return; const s = same.rows[i]; console.log(`${String(Math.round(q[0])).padStart(6)} ${String(q[1]).padStart(6)} ${String(q[2]).padStart(5)} ${String(q[3]).padStart(2)}  | ${s[2].toFixed(2).padStart(5)} ${s[3].toFixed(2).padStart(6)} ${s[4].toFixed(2).padStart(7)} | ${s[0].toFixed(0).padStart(4)} ${(s[1] * 2.237).toFixed(0).padStart(5)} ${s[6]}`); }); }
}
