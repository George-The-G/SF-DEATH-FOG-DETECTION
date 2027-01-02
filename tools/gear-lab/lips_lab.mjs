/* What a wheel's lips do to its grip, on whole wheels as the board page draws them: the numbers `SOLVED` in site/v3/game/skater/hardware.js. Guide: README.md beside this file, "Lips in the game".
     node tools/gear-lab/lips_lab.mjs game           four lips on the same contact patch (44 and 56 mm) at three loads: limit, its angle, stiffness near straight, sliding grip, load on the middle third (4 minutes on four cores)
     node tools/gear-lab/lips_lab.mjs same-width     the same lips on wheels of one whole width, 57 mm
     node tools/gear-lab/lips_lab.mjs worn           a round lipped wheel new and with 3 to 11 mm gone, its edge sharp and undercut
     node tools/gear-lab/lips_lab.mjs worn-load out.json   where the load sits across such worn wheels on two cores, as in tables/worn_strips.json (40 seconds)
   Each wheel is solved whole (core3d.mjs, small strain) and its footprint handed to the friction of wheel.mjs. Lengths in mm. */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { writeFileSync } from 'node:fs';
import { wheelOn } from './core3d.mjs';
import { drawn, thaneMPa, DURO } from './core_shapes.mjs';
import { wheelOf, strips, sideForce } from './wheel.mjs';
import { urethane } from './urethane.mjs';
import { frictionTable, ROADS } from './friction.mjs';

const D = Math.PI / 180, V = 10, SHOVES = [0.25, 0.7, 1.3, 2, 2.8, 3.7, 4.8, 6], FINE = { step: 0.8, reach: 12, tol: 1e-4, mesh: { lip: 0.8, most: 2.4, deep: 7 } };
/** Edge radius, how much wider than its contact patch the wheel is (as `lipped` in workshop.js has it), and how thick the lip stands [GUESS]. */
const LIPS = { square: { lipR: 1.5, more: 2, lipThick: 11 }, thin_square: { lipR: 2.5, more: 4, lipThick: 6 }, beveled: { lipR: 5, more: 7, lipThick: 8 }, round: { lipR: 9, more: 13, lipThick: 11 } };
const CORE = { dia: 34, width: 28, web: { width: 99, y: 0 }, beams: undefined, rim: 2, edge: 2, hub: 13 }; // the board page's usual core, solid

/** Load on every point across a wheel at 233 N, straight down and leaning on one lip with 0.4 and 0.8 of the load. */
function across({ dia, ...w }) {
  const F = 233 / thaneMPa, { m, on } = wheelOn(drawn({ ...CORE, dia }, w), FINE), got = []; on.reset(); let s = on.carry(F);
  const keep = () => got.push({ q: +(s.Fy / s.Fz).toFixed(3), load: on.across().map((r) => +(r.load * 233 / s.Fz).toFixed(2)) }); keep(); for (const v of SHOVES) { s = on.carry(F, v); if (!s) break; keep(); }
  const near = (want) => got.reduce((b, g) => (Math.abs(Math.abs(g.q) - want) < Math.abs(Math.abs(b.q) - want) ? g : b)); return { y: m.top.map((t) => +t.y.toFixed(3)), at: [0, 0.4, 0.8].map(near) };
}
const WORN = [[3, 53, 8], [6, 56, 6], [9, 57, 4], [11, 56, 3]]; // mm gone of a wheel with round lips, how wide what is left touches, how thick its lip stands (profileOf in wheel_wear.js)
function one({ R, patch, width, lipR, lipThick, N }) {
  const { m, on } = wheelOn(drawn(CORE, { R, patch, width, lipR, lipThick }), FINE), F = N / thaneMPa, states = []; let middle = 0;
  for (const dir of [-1, 1]) {
    on.reset(); let s = on.carry(F); if (!s) throw new Error('the wheel would not settle'); const keep = () => { const a = on.across(); return { Fz: s.Fz, Fy: s.Fy, sink: s.sink, shove: s.shove, line: a.map((r) => r.line), a: a.map((r) => r.a) }; };
    if (dir < 0) { states.push(keep()); middle = on.across().reduce((n, r, j) => n + (Math.abs(m.top[j].y) < patch / 6 ? r.load : 0), 0) / s.Fz; }
    for (const v of SHOVES) { s = on.carry(F, dir * v); if (!s) break; states.push(keep()); if (Math.abs(s.Fy / s.Fz) > 1.2) break; }
  }
  states.sort((a, b) => a.Fy / a.Fz - b.Fy / b.Fz);
  const mat = urethane({ duroA: DURO, rebound: 0.7 }), w = wheelOf({ dia: R * 2e-3, patch: patch / 1e3, width: width / 1e3, lipR: lipR / 1e3, coreDia: 0.034, coreW: 0.028, set: 0 }), st = strips(w, mat); st.solved = { y: m.top.map((t) => t.y), dy: [...m.line], sinks: [{ sink: states.find((s) => s.shove === 0).sink, states }] };
  const mu = frictionTable(mat, ROADS.asphalt), at = (d) => sideForce(w, st, mu, N, d * D, V).muY, angles = [8, 10, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 25, 30], ys = angles.map(at), limit = Math.max(...ys), i = ys.indexOf(limit); let peakAt = angles[i];
  if (i && i < angles.length - 1) { const [x0, x1, x2] = angles.slice(i - 1, i + 2), d1 = (ys[i] - ys[i - 1]) / (x1 - x0), q = ((ys[i + 1] - ys[i]) / (x2 - x1) - d1) / (x2 - x0); if (q < 0) peakAt = (x0 + x1) / 2 - d1 / (2 * q); }
  return { limit, peakAt, stiff: at(0.5) / (0.5 * D), slide: (at(40) + at(50) + at(60)) / 3, middle };
}
if (!isMainThread) parentPort.removeAllListeners('message').on('message', (job) => { try { parentPort.postMessage({ ...job, ...(job.across ? across : one)(job.w) }); } catch (e) { parentPort.postMessage({ ...job, wrong: e.message }); } }); // wheel3d_store.mjs listens for solves of its own in every worker: here its listener goes
else if (process.argv[1]?.endsWith('lips_lab.mjs')) {
  const what = process.argv[2] ?? 'game', jobs = [], wheel = (lip, patch, N) => { const { lipR, more, lipThick } = LIPS[lip]; return { R: 36, patch, width: patch + more, lipR, lipThick, N }; };
  if (!['game', 'same-width', 'worn', 'worn-load'].includes(what)) { console.error('game, same-width, worn or worn-load'); process.exit(2); }
  if (what === 'worn-load') for (const dia of [34, 46]) for (const [gone, patch, lipThick] of [[0], ...WORN]) if (36 - gone - dia / 2 > 6) jobs.push({ dia, gone, across: true, w: { dia, ...(gone ? { R: 36 - gone, patch, width: patch, lipR: 0.5, lipThick } : { R: 36, patch: 44, width: 57, lipR: 9, lipThick: 11 }) } });
  for (const N of what === 'worn-load' ? [] : [130, 233, 400]) {
    if (what === 'worn') { jobs.push({ row: `${N} N`, name: 'new', w: wheel('round', 44, N) }); for (const [gone, patch, lipThick] of WORN) jobs.push({ row: `${N} N`, name: `${gone} gone`, w: { R: 36 - gone, patch, width: patch, lipR: 0.5, lipThick, N } }); }
    else for (const patch of what === 'game' ? [44, 56] : [0]) for (const lip in LIPS) jobs.push({ row: patch ? `${patch} mm, ${N} N` : `${N} N`, name: lip, w: wheel(lip, patch || 57 - LIPS[lip].more, N) });
  }
  const base = what === 'worn' ? 'new' : 'beveled', todo = [...jobs], got = []; await Promise.all(Array.from({ length: Math.min(availableParallelism(), todo.length) }, () => new Promise((ok, bad) => { const t = new Worker(new URL(import.meta.url)), next = () => { const j = todo.shift(); if (j) t.postMessage(j); else { t.terminate(); ok(); } }; t.on('error', bad); t.on('message', (r) => { if (r.wrong) bad(new Error(`${r.name}: ${r.wrong}`)); got.push(r); next(); }); next(); })));
  if (what === 'worn-load') { writeFileSync(process.argv[3] ?? 'worn_strips.json', JSON.stringify({ made: 'node tools/gear-lab/lips_lab.mjs worn-load', wheel: { dia: 72, patch: 44, width: 57, lip: 'round', lipR: 9, coreW: 28, duroA: DURO }, units: 'mm; load in N on each point, y toward the board; q: side force over load', N: 233, wheels: jobs.map((j) => { const { y, at } = got.find((g) => g.dia === j.dia && g.gone === j.gone); return { coreDia: j.dia, gone: j.gone, y, at }; }) }).replaceAll('{"coreDia"', '\n{"coreDia"') + '\n'); process.exit(0); }
  const f = (v, d = 2) => v.toFixed(d).padStart(9), KEYS = ['limit', 'peakAt', 'stiff', 'slide', 'middle'], sum = {}; console.log(`${''.padEnd(28)}${KEYS.map((k) => k.padStart(9)).join('')}`);
  for (const j of jobs) { const r = got.find((g) => g.row === j.row && g.name === j.name), b = got.find((g) => g.row === j.row && g.name === base); console.log(`${j.row.padEnd(16)}${j.name.padEnd(12)}${KEYS.map((k) => f(r[k], k === 'peakAt' ? 1 : 3)).join('')}`); (sum[j.name] ??= []).push(KEYS.map((k) => r[k] / b[k])); }
  console.log(`\nAgainst ${base}, mean of all rows:`); for (const [k, l] of Object.entries(sum)) console.log(`${k.padEnd(28)}${KEYS.map((_, i) => f(l.reduce((n, r) => n + r[i], 0) / l.length, 3)).join('')}`);
}
