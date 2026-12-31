/* Boards or versions of the skater side by side, in numbers and without a browser: what the Compare tab of the animations playground shows (site/v3/animations/compare.js). Use it to find a comparison that shows what you changed before George looks at it.
     node tools/play/compare.mjs list [word]                     the ready ones, and every setting that can be compared
     node tools/play/compare.mjs run <what> [more]               one comparison: an id, one:<setting>, or the text that "Copy setup" on the page gives
     node tools/play/compare.mjs run deck.wb=17 deck.wb=26,wheels.duro=78 old [more]   sides written out; prints the entry for comparisons.js
     node tools/play/compare.mjs best <what> [more]              the same boards on every ride and road: where the difference shows most
     node tools/play/compare.mjs best --all                      that for every setting; written to site/v3/animations/shows.js, a minute or two on 4 cores. After a change to the physics, or a new setting
   more: --ride carves --road bad --mph 20 --lb 180 --shape single --seconds 12 --old <commit> (beta's branch unless you say; "none": without) */
import { writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { promisify } from 'node:util';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { ROOT, before } from './pages.mjs';
import { MEASURES, RIDES, ROADS, createCompare, missing, offered, oneSetting, ready, settingOf } from '../../site/v3/animations/compare.js';

const args = process.argv.slice(2), stop = (t) => { console.error(t); process.exit(2); }, flag = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? false : !!args.splice(i, 1); };
const opt = (k) => { const i = args.indexOf(`--${k}`); return i < 0 ? undefined : args.splice(i, 2)[1]; }, num = (v) => (v === undefined ? undefined : Number(v));
const all = flag('all'), seconds = num(opt('seconds')) ?? 12, ref = opt('old'), only = opt('only'), extra = Object.fromEntries(Object.entries({ ride: opt('ride'), road: opt('road'), shape: opt('shape'), mph: num(opt('mph')), lb: num(opt('lb')) }).filter(([, v]) => v !== undefined)), [cmd, ...what] = args;

/** A side from words: "deck.wb=17,wheels.duro=78", or "old". */
function side(text) { if (text === 'old') return { name: 'Old', old: true }; const set = Object.fromEntries(text.split(',').map((q) => { const [k, v] = q.split('='); if (v === undefined) stop(`"${text}": a side is setting=value[,setting=value], or old`); return [k, /^[+-]\d/.test(v) && !(settingOf(k)?.min < 0) ? v : v !== '' && Number.isFinite(Number(v)) ? Number(v) : v]; })); return { name: text.replaceAll(',', ', '), set }; }
function comparison() {
  if (!what.length) stop('compare what? See: compare.mjs list'); const [a] = what; if (a.startsWith('{')) return { ...JSON.parse(a), ...extra }; if (a.startsWith('one:')) return oneSetting(a.slice(4), extra);
  if (!a.includes('=') && a !== 'old') { const c = ready().find((q) => q.id === a); return c ? { ...c, ...extra } : stop(`no comparison "${a}" that this checkout can show. There are: ${ready().map((q) => q.id).join(', ')}`); }
  const c = { ride: 'carves', ...extra, sides: what.map(side) }, bad = missing(c); if (bad.length) stop(`not here: ${bad.join(', ')}`); console.log(`{ id: '...', name: '...', look: '...', ${JSON.stringify(c).slice(1, -1).replaceAll(/"(\w+)":/g, '$1: ').replaceAll('"', "'")} },\n`); return c;
}
async function past(c) { if (ref === 'none' || !c.sides.some((s) => s.old)) return null; const o = before('game/skater/player2.js', ref); console.log(`Old: ${o.commit}, ${o.date}`); return import(pathToFileURL(o.files.get('game/skater/player2.js'))); }
/** All sides, and the first one once more half a pound heavier: what differs between those two is luck. */
function ride(C, c) { C.load({ ...c, sides: c.sides.filter((s) => !s.old || C.before) }); const first = C.set.sides[0]; C.set.sides.push({ ...first, lb: C.boardOf(first).lb + 0.5 }); C.reset(); for (let k = 0; k < seconds * 60; k++) C.step(1 / 60 / C.set.pace); const rows = C.riders.map((q) => ({ name: q.side.name, mph: q.mph, ...C.numbers(q) })), luck = rows.pop(); return { rows, luck }; }
const span = (v) => (v.some((x) => x === null || !Number.isFinite(x)) ? 0 : Math.max(...v) - Math.min(...v));
/** How many times over what anyone would notice the sides differ, per measure, less what luck does. A turn that only one of them takes doesn't count. */
const apart = ({ rows, luck }) => Object.entries(MEASURES).map(([k, m]) => [k, Math.max(0, span(rows.map((r) => r[k])) - span([rows[0][k], luck[k]])) / m.feel]).sort((a, b) => b[1] - a[1]);
const show = (k, v) => (v === null ? 'none' : `${v.toFixed(1)}${MEASURES[k].unit}`);

if (cmd === 'list') {
  const has = (t) => !what[0] || t.toLowerCase().includes(what[0].toLowerCase()); for (const c of ready()) if (has(c.id + c.name)) console.log(`${c.id.padEnd(22)} ${c.name}${c.ask ? ` (open: ${c.ask})` : ''}`);
  for (const q of offered()) if (has(q.key + q.name)) console.log(`one:${q.key.padEnd(18)} ${q.name}: ${q.list ? q.list.map((l) => l[0]).join(' ') : `${q.min} to ${q.max}${q.unit}`}`);
} else if (cmd === 'run') {
  const c = comparison(), C = createCompare({ before: await past(c), alone: true }), out = ride(C, c), { rows } = out; console.log(`${RIDES[c.ride].name}, ${ROADS[C.set.road][0]}, ${C.mph()} mph, ${seconds} s. The last four seconds:`);
  const table = [['', ...rows.map((r) => r.name)], ['Speed', ...rows.map((r) => `${r.mph.toFixed(1)} mph`)], ...Object.entries(MEASURES).map(([k, m]) => [`${m.name}${k === C.watch() ? ' <' : ''}`, ...rows.map((r) => show(k, r[k]))])], wide = table[0].map((_, i) => Math.max(...table.map((r) => r[i].length)));
  for (const r of table) console.log(r.map((t, i) => (i ? t.padStart(wide[i] + 2) : t.padEnd(wide[i]))).join('')); const [k, n] = apart(out)[0]; console.log(n < 1 ? '\nNobody would see a difference here. Try: best' : `\nDiffers most in: ${MEASURES[k].name.toLowerCase()} (${n.toFixed(1)} times what anyone would notice)`);
  if (rows.some((r) => Object.values(r).some((v) => typeof v === 'number' && !Number.isFinite(v)))) stop('A number is broken: do not show this.');
} else if (cmd === 'best') {
  const eye = (q) => (q.k === 'ahead' ? q.n / 4 : q.n); /* side by side they stay side by side: who is ahead can only be read */
  const C = createCompare({ alone: true }), places = [['straight', 'bad'], ['carves', 'good'], ['turns', 'good'], ['fast', 'good'], ['slides', 'good']] /* sliding or turning on bumps, luck decides too much */, of = (c) => places.map(([ride_, road]) => { const out = ride(C, { ...c, ride: ride_, road, watch: undefined, mph: extra.mph ?? 0, sides: c.sides.filter((s) => !s.old) }), [k, n] = apart(out)[0], stops = out.rows.some((r) => r.mph < 5); return { ride: ride_, road, k, n: stops ? 0 : n, stops }; }) /* someone who comes to a stop shows nothing any more */.sort((a, b) => eye(b) - eye(a));
  if (!all) { const c = comparison(); for (const q of of(c)) console.log(`--ride ${q.ride.padEnd(9)} --road ${q.road.padEnd(5)} ${MEASURES[q.k].name}: ${q.n.toFixed(1)} times what anyone would notice${q.stops ? ' (someone comes to a stop)' : ''}`); }
  else {
    const keys = [...new Set(offered().map((q) => q.s.key))], n = availableParallelism(), out = {}; if (only) { for (const key of only.split(',')) { const [b] = of(oneSetting(key)); console.log(JSON.stringify([key, [b.ride, b.road, b.k, Math.round(b.n * 10) / 10]])); } process.exit(0); }
    const parts = await Promise.all(Array.from({ length: n }, (_, i) => promisify(execFile)(process.execPath, [fileURLToPath(import.meta.url), 'best', '--all', '--only', keys.filter((_, k) => k % n === i).join(), '--seconds', String(seconds)]))), found = Object.fromEntries(parts.flatMap((q) => q.stdout.trim().split('\n').map((l) => JSON.parse(l)))); for (const k of keys) { out[k] = found[k]; console.log(k.padEnd(18), out[k].join(' ')); }
    writeFileSync(join(ROOT, 'site/v3/animations/shows.js'), `/* On which ride and road each setting shows most between low and high, in which number, and how many times what anyone would notice. Written by: node tools/play/compare.mjs best --all */\nexport const SHOWS = {\n${Object.entries(out).map(([k, v]) => `  '${k}': ${JSON.stringify(v).replaceAll('"', "'").replaceAll(',', ', ')},`).join('\n')}\n};\n`);
  }
} else stop((await import('node:fs')).readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0].slice(3));
