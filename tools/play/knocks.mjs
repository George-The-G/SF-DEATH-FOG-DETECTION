/* How often he would lose a made-up slide when the world throws something at him: cracks, bad pavement, dust, a sticky patch, dips, side slopes, gusts, a slip of the thumb, shoves from all around (site/v3/animations/knocks.js).
   One knock a ride at a random moment, the same rides and the same knocks for every version. Falls from slides are off in the game. Counted are falls: he is past catching himself for more than 0.2 s; and close calls: he is past it for a moment.
     node tools/play/knocks.mjs [rides of each kind, 400] [name:file.TABLE.key=value,... ...]     without a version: the game as it is
     HARD=1.5 before it makes every knock half as hard again.
     node tools/play/knocks.mjs 400 game new:biomech.HEFT.on=1,biomech.HEFT.turns=0 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { street } from '../../site/v3/animations/street.js';
import { KNOCKS, createKnocks } from '../../site/v3/animations/knocks.js';

const KINDS = ['none', ...Object.keys(KNOCKS)], S = '../../site/v3/game/';
if (isMainThread) {
  const [n = '400', ...sides] = process.argv.slice(2), N = +n, V = sides.length ? sides : ['game']; if (!(N > 0)) throw new Error('first how many rides of each kind, e.g. 400');
  const cores = availableParallelism(), jobs = Array.from({ length: cores }, (_, c) => new Promise((ok, no) => new Worker(fileURLToPath(import.meta.url), { workerData: { c, cores, N, V } }).on('message', ok).on('error', no)));
  const all = await Promise.all(jobs), sum = (v, k, f) => all.reduce((a, r) => a + r[v][k][f], 0);
  console.log(`${N} rides of each kind: close calls, and of them falls\n${''.padEnd(28)}${V.map((v) => v.split(':')[0].padStart(16)).join('')}`);
  const total = V.map(() => 0);
  for (const [k, kind] of KINDS.entries()) console.log((KNOCKS[kind] || 'Nothing').padEnd(28) + V.map((_, v) => { const f = sum(v, k, 'near'); if (k) total[v] += f; return `${f} (${sum(v, k, 'fell')})`.padStart(16); }).join(''));
  console.log('All the knocks'.padEnd(28) + total.map((t) => `${(100 * t / N / (KINDS.length - 1)).toFixed(1)} %`.padStart(16)).join(''));
} else {
  const { c, cores, N, V } = workerData, { createBody } = await import(S + 'skater/player2.js'), { newThumb } = await import(S + 'ui/hand.js'), files = { biomech: await import(S + 'skater/biomech.js'), arms: await import(S + 'skater/arms.js'), slide_sense: await import(S + 'skater/slide_sense.js') };
  const out = V.map(() => KINDS.map(() => ({ fell: 0, near: 0 }))), BOARDS = ['ryan_zm1', 'freeride', 'cruiser'];
  V.forEach((text, v) => {
    const undo = []; for (const t of (text.split(':')[1] || '').split(',').filter(Boolean)) { const [path, val] = t.split('='), [f, T, key] = path.split('.'), tab = files[f]?.[T]; if (!tab || !(key in tab)) throw new Error(`no number ${path}`); undo.push([tab, key, tab[key]]); tab[key] = JSON.parse(val); }
    for (let i = c; i < N; i += cores) for (const [k, kind] of KINDS.entries()) { const r = ride(i, kind); if (r.fell) out[v][k].fell++; if (r.near) out[v][k].near++; }
    for (const [tab, key, was] of undo) tab[key] = was;
  });
  parentPort.postMessage(out);

  function ride(i, kind) {
    let a = (i * 7919 + 13) % 2147483647; const r = () => (a = (a * 48271) % 2147483647) / 2147483647, R = (lo, hi) => lo + (hi - lo) * r(), side = () => (r() < 0.5 ? 1 : -1); for (let q = 0; q < 5; q++) r();
    const b = createBody(createWorld()), th = newThumb(); b.setPreset(BOARDS[i % 3]); b.s.skill = R(0.2, 1); b.s.strength = R(0.7, 1.3); b.place(0, 0, 0, R(8, 20)); th.size(390, 844, 590, 1); th.stance = 1;
    let d = side(), t = 300; const y = 700 - R(-110, 95), seg = [[100, -d * 20, 200]], many = 1 + Math.floor(r() * 4); for (let q = 0; q < many; q++) { seg.push([t += R(200, 500), d * R(75, 125), R(60, 130)]); t += R(400, 1100); d = -d; }
    const end = t + 300, at = R(300, end + 200), how = { hard: r() * (+process.env.HARD || 1), way: side(), turn: R(-Math.PI, Math.PI) }; let l = 0, hit = false, near = false; th.down(1, 195, y, 0);
    for (let n = 1; n < (end + 2500) / 16.667; n++) {
      const T = n * 16.667; if (!hit && T >= at) { hit = true; if (kind !== 'none') knocks.begin(kind, b, how); }
      const [ox, oy] = knocks.thumb(1 / 60); if (T < end) { let dx = 0; for (const [f, to, ms] of seg) dx += (to - dx) * Math.min(1, Math.max(0, (T - f) / ms)); th.move(1, 195 + dx + ox, y + oy, T); } else if (l >= 0 && !b.let) { th.up(1, T); b.let = true; }
      knocks.tick(b, 1 / 60); th.feel(b.s.air > 0, b.s.on); const q = th.read(T); b.step({ steer: q.steer, thr: q.thr, btn: q.btn, intent: { ...th.intent(T, b.s.speed) } }, {});
      const s = b.sim.s, p = b.sim.bio.s; l = Math.max(Math.abs(p.tipLat), Math.abs(p.tipLon)) > 1 && s.speed > 4 ? l + 1 : 0; if (l > 2) near = true; if (l > 12) return { fell: true, near };
    }
    return { fell: false, near };
    function createWorld() { knocks = createKnocks(street('good', R(0.03, 0.12))); return knocks.world; }
  }
}
var knocks;
