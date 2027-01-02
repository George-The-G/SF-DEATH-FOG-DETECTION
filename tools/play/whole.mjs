/* How often the whole skeleton (site/v3/animations/whole.js, a trial, not in the game) stays on the board of today's rider in made-up slides: both sides, any height, 10 to 40 mph, short and long, light and heavy riders. Counted for both: today's rider is lost when he is past catching himself for more than 0.2 s, the skeleton when a shoe is 16 cm off its place, even if he still stands, or when he touches the road; off=1 counts only the road.
     node tools/play/whole.mjs [slides, 200] [key=value ...]     numbers of WHOLE to try, e.g. far=2 stand.0=0.2
     SHOW=1 before it lists the slides he is lost in. SHOVE=60 shoves the skeleton's chest at a random moment, N s, from any side (not today's body). FROM=1000 takes other slides. RIDE=straight, carves or turns instead of slides. */
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';

if (isMainThread) {
  const [n = '200', ...keys] = process.argv.slice(2), N = +n; if (!(N > 0)) throw new Error('first how many slides, e.g. 200');
  const cores = availableParallelism(), all = (await Promise.all(Array.from({ length: cores }, (_, c) => new Promise((ok, no) => new Worker(fileURLToPath(import.meta.url), { workerData: { c, cores, N, keys } }).on('message', ok).on('error', no))))).flat().sort((a, b) => a.i - b.i);
  const mean = (q, f) => (q.length ? q.reduce((a, r) => a + f(r), 0) / q.length : 0), part = (q) => `${q.filter((r) => r.down).length} of ${q.length}`.padStart(13);
  if (process.env.SHOW) for (const r of all) if (r.down || r.today) console.log(JSON.stringify(r));
  console.log(`lost: the skeleton ${part(all)}, today's body ${String(all.filter((r) => r.today).length).padStart(3)} | stays on ${(100 * mean(all, (r) => (r.down ? r.down / 4.1 : 1))).toFixed(1)} % of the time | off the pose ${(mean(all, (r) => r.cm)).toFixed(1)} cm | ms a tick ${mean(all, (r) => r.ms).toFixed(2)}`);
  const by = [...all].sort((a, b) => a.beyond - b.beyond), third = Math.ceil(all.length / 3); console.log(`  drawn weight over 10 cm past the edge of what his feet can hold: ${(100 * mean(all, (r) => r.beyond)).toFixed(0)} % of the time; lost in the third of the rides with the least of that ${part(by.slice(0, third)).trim()}, with the most ${part(by.slice(-third)).trim()}`);
  for (const [name, f] of [['heelside', (r) => r.way > 0], ['toeside', (r) => r.way < 0], ['tucked', (r) => r.up < -25], ['middle', (r) => Math.abs(r.up) <= 25], ['tall', (r) => r.up > 25], ['under 20 mph', (r) => r.mph < 20], ['over 30 mph', (r) => r.mph > 30]]) console.log(`  ${name.padEnd(14)}${part(all.filter(f))}`);
} else {
  const { c, cores, N, keys } = workerData, { createCompare } = await import('../../site/v3/animations/compare.js'), { createWhole, WHOLE } = await import('../../site/v3/animations/whole.js'), out = [], C = createCompare({ alone: true }), shove = +process.env.SHOVE || 0;
  for (const k of keys) { const [path, v] = k.split('='), at = path.split('.'), last = at.pop(), o = at.reduce((x, y) => x[y], WHOLE); if (!o || !(last in o)) throw new Error(`no number ${path}`); o[last] = JSON.parse(v); }
  for (let i = c; i < N; i += cores) {
    let a = 1 + (Math.imul(i + 1 + (+process.env.FROM || 0), 2654435761) >>> 2) % 2147483646; const r = () => (a = (a * 48271) % 2147483647) / 2147483647, R = (lo, hi) => lo + (hi - lo) * r(); for (let q = 0; q < 5; q++) r();
    const way = r() < 0.5 ? 1 : -1, up = Math.round(R(-80, 80)), mph = Math.round(R(10, 40)), hold = Math.round(R(300, 1800)), lb = Math.round(R(120, 240)), when = Math.round(R(95, 200)), from = R(0, 2 * Math.PI);
    C.load({ id: 'x', name: '', ride: process.env.RIDE || 'slide', lb, shape: 'none', way, up, mph, hold, sides: [{ name: 'a' }] }); C.still = true; C.reset(); const q = C.riders[0]; let w = null, cm = 0, n = 0, l = 0, today = 0, ms = 0, beyond = 0;
    for (let k = 0; k < 320; k++) {
      C.step(1 / 60 + 1e-7); q.grade = C.grade; if (k < 10) continue; w ??= createWhole(q); const p = q.body.sim.bio.s; l = Math.max(Math.abs(p.tipLat), Math.abs(p.tipLon)) > 1 && q.body.sim.s.speed > 4 ? l + 1 : 0; if (l > 12) today ||= k;
      if (w.down) continue; const t0 = performance.now(), on = w.step(); if (!on) continue; if (process.env.SHOW) (w.trace ??= []).push([...w.moved.flat().map((x) => +x.toFixed(2)), +Math.hypot(...w.xi).toFixed(2), +w.tilt.toFixed(0), +w.over.toFixed(2)].join(' ')); ms += performance.now() - t0; n++; if (w.down) break; cm += w.error * 100; beyond += Math.hypot(...w.past) > 0.1; if (shove && n === when - 73) w.body.knock(1, shove * Math.cos(from), 0, shove * Math.sin(from));
    }
    out.push({ i, way, up, mph, hold, lb, down: w.down && +(w.down / 60).toFixed(2), why: w.why, first: w.trace && [['shoes', (x) => Math.max(...x.slice(0, 4).map(Math.abs)) > 0.1], ['weight', (x) => x[4] > 0.1], ['trunk', (x) => x[5] > 45]].map(([n, f]) => [w.trace.findIndex((x) => f(x.split(' ').map(Number))), n]).filter((x) => x[0] >= 0).sort((a, b) => a[0] - b[0]).map((x) => `${x[1]} ${(x[0] / 60 + 0.17 - 0.79 - hold / 1000).toFixed(2)}`), // what went first, s after the thumb let the slide go
       today: today && +(today / 60).toFixed(2), beyond: beyond / n, cm: cm / n, ms: ms / n });
  }
  parentPort.postMessage(out);
}
