/* Does every setting of the board and the skater change how it rides, and how? Turns each one from low to high with everything else left alone, rides the same made-up rides, and says what came of it.
     node tools/gear-test/gear.mjs [run] [--only truck.angle,wheels] [--save <file.json>] [--full]   measure; a table for each setting. --full: every measure, not only what a rider would notice
     node tools/gear-test/gear.mjs list                    which settings and what is measured
     node tools/gear-test/gear.mjs compare <a.json> <b.json>   what changed between two saved runs, for instance before and after a change to the physics
     node tools/gear-test/gear.mjs check [file.json]        are the descriptions in site/v3/game/open/effects.js still what is measured? (claims.json)
   Guide: README.md beside this file. */
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { measure, MEASURES } from '../../site/v3/game/open/rides.js';
import { settings, BASES, baseOf } from '../../site/v3/game/open/settings.js';
import { judge, mean, usualEnds } from './judge.mjs';

const here = fileURLToPath(import.meta.url), CLAIMS = new URL('./claims.json', import.meta.url);
/** Every ride there is to do: [setting, way, level, base], the bare base boards first. */
function jobs(only) {
  const all = settings(), want = all.map((s, i) => [s, i]).filter(([s]) => !only.length || only.some((o) => s.key === o || s.key.startsWith(`${o}.`)));
  return [...Object.keys(BASES).map((b) => ({ base: b })), ...want.flatMap(([s, i]) => s.ways.flatMap((w, j) => w.at.flatMap((_, k) => (s.once ? ['none'] : Object.keys(BASES)).map((base) => ({ s: i, w: j, k, base })))))];
}
if (!isMainThread) { const all = settings(), seen = new Map(); parentPort.on('message', (q) => { const base = baseOf(q.base), setup = q.s === undefined ? base : all[q.s].ways[q.w].at[q.k].setup(base), id = JSON.stringify(setup); if (!seen.has(id)) seen.set(id, measure(setup)); parentPort.postMessage({ q, m: seen.get(id) }); }); }

async function run(only) {
  const todo = jobs(only), total = todo.length, all = settings(), out = { bases: {}, settings: {} }; if (total <= 3) throw new Error('no such setting: see `list`');
  await new Promise((done, fail) => {
    let n = 0; for (let i = 0; i < Math.min(availableParallelism(), total); i++) {
      const w = new Worker(here), next = () => { const q = todo.shift(); if (q) w.postMessage(q); else w.terminate(); }; w.on('error', fail);
      w.on('message', ({ q, m }) => { if (q.s === undefined) out.bases[q.base] = m; else { const s = all[q.s], at = s.ways[q.w].at[q.k]; const r = (((out.settings[s.key] ||= { name: s.name, unit: s.unit, list: !!s.list, real: s.real, ways: {} }).ways[s.ways[q.w].way] ||= {})[q.base] ||= []); r[q.k] = { v: at.v, by: at.by, name: at.name, usual: at.usual, m }; }
        if (++n % 50 === 0 && process.stderr.isTTY) process.stderr.write(`\r${n} of ${total}`); if (n === total) done(); next(); });
      next();
    }
  });
  for (const s of Object.values(out.settings)) for (const w in s.ways) s.ways[w] = Object.fromEntries(Object.keys(BASES).filter((b) => s.ways[w][b]).map((b) => [b, s.ways[w][b]])); // however the threads finished
  out.settings = Object.fromEntries(all.filter((s) => out.settings[s.key]).map((s) => [s.key, out.settings[s.key]])); return out;
}

const num = (v, u) => (!Number.isFinite(v) ? '-' : `${+v.toFixed(Math.abs(v) < 3 ? 2 : Math.abs(v) < 30 ? 1 : 0)}${u ? ` ${u}` : ''}`), said = (q) => (q.by && q.v > 0 ? `+${q.v}` : `${q.v}`);
function print(data, full) {
  for (const [key, s] of Object.entries(data.settings)) {
    const j = judge(s); console.log(`\n## ${s.name}  (${key})  ${j.verdict.toUpperCase()}`); for (const t of j.notes) console.log(`   ! ${t}`);
    for (const [way, all] of Object.entries(s.ways)) for (const bases of full ? Object.entries(all).map(([b, r]) => ({ [b]: r })) : [all]) {
      const shown = MEASURES.filter((q) => full || j.felt.concat(j.wide).some((f) => f.way === way && f.key === q.key)), names = Object.keys(bases), row = bases[names[0]]; if (!shown.length) continue; const [lo, hi] = usualEnds(row);
      console.log(`   ${[way, names.length > 1 ? 'average of the boards' : BASES[names[0]]].filter(Boolean).join(', ')}: ${row.map(said).join(' | ')}${s.unit ? ` ${s.unit}` : ''}${s.list ? '' : `   (people use ${said(row[lo])} to ${said(row[hi])})`}`);
      for (const q of shown) console.log(`      ${q.name.padEnd(40)} ${row.map((_, i) => num(mean(names.map((b) => mean(bases[b][i].m[q.key])))).padStart(6)).join(' ')} ${q.unit}`);
    }
  }
}

if (isMainThread) {
  const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? '' : args.splice(i, 2)[1]; }, flag = (k) => { const i = args.indexOf(`--${k}`); if (i >= 0) args.splice(i, 1); return i >= 0; }, load = (f) => JSON.parse(readFileSync(f, 'utf8'));
  const only = opt('only').split(',').filter(Boolean), save = opt('save'), full = flag('full'), [cmd = 'run', a, b] = args;
  if (cmd === 'list') { for (const s of settings()) console.log(s.key.padEnd(20), s.name.padEnd(26), s.ways.map((w) => w.way || 'one').join(', '), ' ', s.ways[0].at.map(said).join(' | '), s.unit); console.log(''); for (const q of MEASURES) console.log(q.key.padEnd(16), `${q.name}, ${q.unit}. Noticed from ${q.feel}`); }
  else if (cmd === 'run') { const data = await run(only); if (save) writeFileSync(save, JSON.stringify(data)); print(data, full); }
  else if (cmd === 'show') print(load(a), full);
  else if (cmd === 'compare') { const x = load(a), y = load(b); let n = 0; for (const key in y.settings) if (x.settings[key]) { const p = judge(x.settings[key]), q = judge(y.settings[key]); const was = new Map(p.effects.map((e) => [e.id, e])); const news = q.effects.filter((e) => { const o = was.get(e.id); return o && Math.abs(e.steps - o.steps) >= 1; });
    if (p.verdict !== q.verdict || news.length) { n++; console.log(`\n## ${y.settings[key].name} (${key}): ${p.verdict}${p.verdict === q.verdict ? '' : ` -> ${q.verdict}`}`); for (const e of news) console.log(`   ${e.way ? `${e.way}, ` : ''}${e.name}, low to high ${num(was.get(e.id).change)} -> ${num(e.change)} ${e.unit}`); } } console.log(n ? '' : 'Nothing a rider would notice.'); }
  else if (cmd === 'check') { const claims = load(CLAIMS), data = a ? load(a) : await run(only.length ? only : Object.keys(claims)); let bad = 0, n = 0;
    for (const [key, list] of Object.entries(claims)) { const s = data.settings[key]; if (!s) continue; const j = judge(s); for (const c of list) { n++; const wrong = j.broken(c); if (wrong) { bad++; console.log(`${key}: ${wrong}`); } } }
    console.log(`${n - bad} of ${n} claims hold.`); if (bad) process.exitCode = 1; }
  else { console.error('run, list, show, compare or check'); process.exitCode = 2; }
}
