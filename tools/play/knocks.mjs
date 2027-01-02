/* How often he would lose a made-up slide when the world throws something at him: cracks, bad pavement, dust, a sticky patch, dips, side slopes, gusts, a slip of the thumb, shoves from all around (site/v3/animations/knocks.js).
   One knock a ride at a random moment, the same rides and the same knocks for every version. Falls from slides are off in the game. Counted are falls: he is past catching himself for more than 0.2 s; and close calls: he is past it for a moment.
     node tools/play/knocks.mjs [rides of each kind, 400] [name:file.TABLE.key=value,... ...]     without a version: the game as it is
     HARD=1.5 before it makes every knock half as hard again. GRAB=1: in every slide he takes the board by the hand, each of the five grabs in turn, and below it says what that did: N he pulls with, Nm he turns the board with, how far off its angle the board is, how near he is to tipping (1: past catching himself).
     ONLY=none,gust only these; the same ride is often lost whatever is thrown at it, so for falls many rides with one kind say more than few with all. OWN=1 rides a board of his own. SHOW=1 lists the rides he is lost in. FOLLOW=1: the thumb as a player on a phone has it, where it also turns his shoulders in a slide.
     weights=out.json in a version: a training that is not in the game.
     node tools/play/knocks.mjs 400 game new:biomech.HEFT.on=1 */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { street } from '../../site/v3/animations/street.js';
import { KNOCKS, createKnocks } from '../../site/v3/animations/knocks.js';

const KINDS = process.env.ONLY ? process.env.ONLY.split(',') : ['none', ...Object.keys(KNOCKS)], S = '../../site/v3/game/', GRABBED = ['melon', 'nose', 'tail', 'stalefish', 'Indy'];
if (isMainThread) {
  const [n = '400', ...sides] = process.argv.slice(2), N = +n, V = sides.length ? sides : ['game']; if (!(N > 0)) throw new Error('first how many rides of each kind, e.g. 400');
  const cores = availableParallelism(), jobs = Array.from({ length: cores }, (_, c) => new Promise((ok, no) => new Worker(fileURLToPath(import.meta.url), { workerData: { c, cores, N, V } }).on('message', ok).on('error', no)));
  const all = await Promise.all(jobs), sum = (v, k, f) => all.reduce((a, r) => a + r[v][k][f], 0);
  console.log(`${N} rides of each kind: close calls, and of them falls\n${''.padEnd(28)}${V.map((v) => v.split(':')[0].padStart(16)).join('')}`);
  const total = V.map(() => 0), G = +process.env.GRAB;
  for (const [k, kind] of KINDS.entries()) console.log((KNOCKS[kind] || 'Nothing').padEnd(28) + V.map((_, v) => { const f = sum(v, k, 'near'); if (k) total[v] += f; return `${f} (${sum(v, k, 'fell')})`.padStart(16); }).join(''));
  if (KINDS.length > 1) console.log('All the knocks'.padEnd(28) + total.map((t) => `${(100 * t / N / (KINDS.length - 1)).toFixed(1)} %`.padStart(16)).join(''));
  if (G) for (let g = 0; g < 5; g++) console.log(`Falls, ${GRABBED[g]}`.padEnd(34) + V.map((_, v) => String(all.reduce((a, r) => a + r[v].did[g][7], 0)).padStart(16)).join(''));
  if (G) console.log('Falls, of them started in switch'.padEnd(34) + V.map((_, v) => String(all.reduce((a, r) => a + r[v].did.reduce((p, d) => p + d[8], 0), 0)).padStart(16)).join(''));
  if (G) for (const [k, name, unit] of [[0, 'He pulls with', 'N'], [1, 'He turns the board with', 'Nm'], [2, 'Board off its angle', 'deg'], [3, 'How near to tipping', ''], [4, 'Of it the worst tenth', '']]) for (let g = 0; g < 5; g++) console.log(`${name}, ${GRABBED[g]}`.padEnd(34) + V.map((_, v) => { const n = all.reduce((a, r) => a + r[v].did[g][5], 0); return `${(all.reduce((a, r) => a + r[v].did[g][k], 0) / Math.max(1, k === 4 ? all.reduce((a, r) => a + r[v].did[g][6], 0) : n)).toFixed(k > 2 ? 3 : 1)} ${unit}`.padStart(16); }).join(''));
} else {
  const { c, cores, N, V } = workerData, { createBody } = await import(S + 'skater/player2.js'), { newThumb } = await import(S + 'ui/hand.js'), files = { biomech: await import(S + 'skater/biomech.js'), arms: await import(S + 'skater/arms.js'), weights: await import(S + 'skater/slide_weights.js'), slide_sense: await import(S + 'skater/slide_sense.js') }, { freshBuild } = await import(S + 'skater/workshop.js');
  const out = V.map(() => Object.assign(KINDS.map(() => ({ fell: 0, near: 0 })), { did: [] })), did = Array.from({ length: 5 }, () => new Float64Array(9)), BOARDS = ['ryan_zm1', 'freeride', 'cruiser'];
  V.forEach((text, v) => {
    const undo = []; for (const t of (text.split(':')[1] || '').split(',').filter(Boolean)) { const [path, val] = t.split('='); if (path === 'weights') { const w = files.weights.WEIGHTS; JSON.parse(readFileSync(val, 'utf8')).weights.forEach((x, k) => { undo.push([w, k, w[k]]); w[k] = x; }); continue; } const [f, T, key] = path.split('.'), tab = files[f]?.[T]; if (!tab || !(key in tab)) throw new Error(`no number ${path}`); undo.push([tab, key, tab[key]]); tab[key] = JSON.parse(val); }
    for (let i = c; i < N; i += cores) for (const [k, kind] of KINDS.entries()) { const r = ride(i, kind); if (r.fell) { out[v][k].fell++; if (process.env.SHOW) console.log(text.split(':')[0], i, kind, r.at); } if (r.near) out[v][k].near++; }
    for (const [tab, key, was] of undo) tab[key] = was; out[v].did = did.map((d) => [...d]); for (const d of did) d.fill(0);
  });
  parentPort.postMessage(out);

  function ride(i, kind) {
    let a = (i * 7919 + 13) % 2147483647; const r = () => (a = (a * 48271) % 2147483647) / 2147483647, R = (lo, hi) => lo + (hi - lo) * r(), side = () => (r() < 0.5 ? 1 : -1); for (let q = 0; q < 5; q++) r();
    const b = createBody(createWorld()), th = newThumb(); b.setPreset(...(process.env.OWN ? [null, { build: freshBuild(['none', 'single', 'double'][i % 3]), lb: 180 }] : [BOARDS[i % 3]])); b.s.skill = R(0.2, 1); b.s.strength = R(0.7, 1.3); b.place(0, 0, 0, R(8, 20)); const back = process.env.GRAB && i % 30 > 14 && (process.env.OWN || i % 3); if (back) { b.sim.s.psi = Math.PI; b.sim.s.fakie = true; } th.size(390, 844, 590, 1); th.stance = 1; if (process.env.FOLLOW) th.follow = true; // back: every other one in switch, but not on split trucks: nobody rides them that way
    let d = side(), t = 300; const y = 700 - R(-110, 95), seg = [[100, -d * 20, 200]], many = 1 + Math.floor(r() * 4); for (let q = 0; q < many; q++) { seg.push([t += R(200, 500), d * R(75, 125), R(60, 130)]); t += R(400, 1100); d = -d; }
    const end = t + 300, at = R(300, end + 200), how = { hard: r() * (+process.env.HARD || 1), way: side(), turn: R(-Math.PI, Math.PI) }; let l = 0, hit = false, near = false; const worst = []; th.down(1, 195, y, 0);
    for (let n = 1; n < (end + 2500) / 16.667; n++) {
      const T = n * 16.667; if (!hit && T >= at) { hit = true; if (kind !== 'none') knocks.begin(kind, b, how); }
      const [ox, oy] = knocks.thumb(1 / 60); if (T < end) { let dx = 0; for (const [f, to, ms] of seg) dx += (to - dx) * Math.min(1, Math.max(0, (T - f) / ms)); th.move(1, 195 + dx + ox, y + oy, T); } else if (l >= 0 && !b.let) { th.up(1, T); b.let = true; }
      knocks.tick(b, 1 / 60); th.feel(b.s.air > 0, b.s.on, ...(process.env.FOLLOW ? [b.sim.s.round || 0, b.sim.s.slide || 0] : [])); const q = th.read(T), g = i % 5, holds = process.env.GRAB && T > 620 && T < end; b.step({ steer: q.steer, thr: q.thr, btn: q.btn | (holds ? 128 | (g === 4 ? 8 : g) : 0), intent: { ...th.intent(T, b.s.speed) } }, {});
      const s = b.sim.s, p = b.sim.bio.s; if (holds && Math.abs(s.slide) > 0.25) { const d = did[g], tip = Math.max(Math.abs(p.tipLat), Math.abs(p.tipLon)), t = b.sim.bio.told; d[0] += t.pull; d[1] += Math.abs(t.turn); d[2] += Math.abs(p.holdErr) * 57.3; d[3] += tip; d[5]++; worst.push(tip); }
      l = Math.max(Math.abs(p.tipLat), Math.abs(p.tipLon)) > 1 && s.speed > 4 ? l + 1 : 0; if (l > 2) near = true; if (l > 12) return { ...tell(true), at: `${(T / 1000).toFixed(2)} s of ${(end / 1000).toFixed(2)}, ${Math.round(s.speed * 2.237)} mph, slide ${Math.round(s.slide * 57.3)}` };
    }
    return tell(false);
    function tell(fell) { worst.sort((a, b) => b - a); const n = Math.ceil(worst.length / 10), d = did[i % 5]; for (let q = 0; q < n; q++) d[4] += worst[q]; d[6] += n; if (fell) { d[7]++; if (i % 30 > 14) d[8]++; } return { fell, near }; }
    function createWorld() { knocks = createKnocks(street('good', R(0.03, 0.12))); return knocks.world; }
  }
}
var knocks;
