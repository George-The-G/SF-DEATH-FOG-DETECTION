/* The physics benchmark: scores the game's skating physics against real recorded rides. Guide: tools/physics-bench/README.md.
     node tools/physics-bench/bench.mjs add <rider> <files.csv ...>   takes in a new rider's RaceBox files
     node tools/physics-bench/bench.mjs files                    checks every recording and says what is wrong with it
     node tools/physics-bench/bench.mjs run [--save name]        scores the physics of this checkout
     node tools/physics-bench/bench.mjs compare <a> <b>          is saved score b better than a, test by test
     node tools/physics-bench/bench.mjs check                    breaks the physics on purpose and shows what the benchmark notices
     node tools/physics-bench/bench.mjs mark <rider> <road n|all> <tuned|spent>   notes that rides were used before
   Options for run: --physics <checkout> other physics, --rider <folder>, --open also ride fresh recordings (each is fresh only once), --thumb also the game's rider (about a minute),
   --weights <file> other weights for him (slide_sense). --physics works with check too.
   Recordings live in the git-ignored data/calibration/bench/. Nothing printed names a date, place or file. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPhysics, ROOT } from './physics.mjs';
import { STORE, riders, loadRider, addRider, ledger } from './library.mjs';
import { rideThumbs } from './rider.mjs';
import { rideAll, judge, versus, TESTS } from './score.mjs';

process.on('uncaughtException', (e) => { console.error(flag('part') || !e.message ? e : `Stopped: ${e.message}`); process.exit(2); });
process.stdout.on('error', () => {}); // the reader of a pipe may stop early; saving goes on
const args = process.argv.slice(2), cmd = args[0], flag = (n) => args.includes(`--${n}`), opt = (n, d) => (flag(n) ? args[args.indexOf(`--${n}`) + 1] : d);
const num = (x, d = 1) => (x === null || x === undefined || Number.isNaN(x) ? '-' : x.toFixed(d)), pad = (s, n) => String(s).padEnd(n), dec = (u) => (u === 'g' ? 2 : u === '%' ? 0 : 1);
const git = (root) => { try { return execFileSync('git', ['-C', root, 'rev-parse', '--short', 'HEAD'], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return 'unknown'; } };
const SET = { tuned: 'practice', spent: 'check', seen: 'check', fresh: 'exam' };

if (flag('save') && !/^[\w.-]+$/.test(opt('save') || '')) throw new Error('the name of a score may hold letters, digits, dots and dashes only');
const root = resolve(opt('physics', ROOT)), physics = await loadPhysics(root), book = ledger();
/** Every rider that can be read. One with a fault is named and left out, so that he doesn't stop the others. */
const load = () => {
  if (flag('rider') && !riders().includes(opt('rider'))) throw new Error(`there is no rider ${opt('rider')}; there are: ${riders().join(', ')}`);
  const libs = (flag('rider') ? [opt('rider')] : riders()).flatMap((id) => { try { return [loadRider(id, physics.hardware.PRESETS)]; } catch (e) { console.error(`${id}: LEFT OUT, ${e.message}`); return []; } });
  if (libs.flatMap((l) => l.runs.map((q) => book.learn(q))).some(Boolean) && !flag('part')) book.save(); return libs;
};
/** Fingerprint of the benchmark's own rules: scores made by different rules can't be compared. */
const rules = createHash('sha256').update(['score', 'rig', 'events', 'rider', 'library'].map((f) => readFileSync(new URL(`${f}.mjs`, import.meta.url), 'utf8').replace(/\r/g, '')).join('')).digest('hex').slice(0, 10);
const none = (held) => { console.log(held ? 'Nothing to score: every accepted ride is fresh. "run --open" rides them once, as a final test. To work with them instead, mark some first: mark <rider> <road number|all> spent' : 'Nothing to score: no recording was accepted. "files" says why.'); process.exit(2); };
if (cmd === 'add') { const r = addRider(args[1], args.slice(2)); console.log(`${r.copied} files copied. ${r.fresh ? 'Now fill in his weight and gear' : 'His gear was already there'}: ${r.file}\nThen: node tools/physics-bench/bench.mjs files`); process.exit(0); }
if (!riders().length && cmd !== undefined) { console.error(`No riders in ${STORE}. The guide says how to add one.`); process.exit(2); }

/** Which runs may be ridden: fresh ones only with --open. */
const allowed = (lib) => { const held = lib.runs.filter((r) => book.of(r) === 'fresh' && !flag('open')); return { ...lib, runs: lib.runs.filter((r) => !held.includes(r)), held }; };

function table(rows, title) {
  console.log(`\n${title}\n${pad('', 48)}${pad('off by', 9)}${pad('95 % range', 13)}${pad('leans', 8)}${pad('can judge', 11)}${pad('himself', 9)}${pad('a guess', 9)}${pad('pieces', 8)}verdict`);
  return TESTS.filter((t) => rows.some((r) => r.kind === t.kind)).map((t) => {
    const j = judge(t, rows), d = dec(t.unit); if (j.value === undefined) { console.log(`${pad(t.say, 48)}${pad('', 67)}${pad(j.n, 8)}${j.verdict}`); return j; }
    console.log(`${pad(t.say, 48)}${pad(num(j.value, d) + (t.unit === '%' ? ' %' : ''), 9)}${pad(`${num(j.spread[0], d)} to ${num(j.spread[1], d)}`, 13)}${pad(j.bias === undefined ? '' : (j.bias > 0 ? '+' : '') + num(j.bias, d), 8)}${pad(j.limit === undefined ? '' : `±${num(j.limit, d)}`, 11)}${pad(num(j.bar, d), 9)}${pad(num(j.guess, d), 9)}${pad(j.n, 8)}${j.verdict}`); return j;
  });
}

// @sec: commands
if (cmd === 'files') {
  for (const lib of load()) {
    console.log(`\n${lib.rider.code}: ${lib.runs.length} runs on ${lib.roads.length} roads`);
    for (const r of lib.runs) console.log(`  ${pad(r.name, 24)}${pad(book.of(r), 7)}${pad(`${Math.round(r.samples.length / 25)} s`, 7)}${r.gyro ? 'slide angles usable' : 'no slide angles'}${r.warn.length ? `\n      ${r.warn.join('\n      ')}` : ''}`);
    for (const r of lib.refused) console.log(`  ${pad(r.name, 24)}REFUSED: ${r.why.join('; ')}`);
  }
} else if (cmd === 'run') {
  const all = [], t0 = Date.now(), data = [], roads = {}, libs = [], drags = {}, status = new Map();
  for (const full of load()) {
    const lib = allowed(full), { rows, drag } = rideAll(physics, lib, { statusOf: (q) => book.of(q) }); all.push(...rows); libs.push(lib); Object.assign(drags, Object.fromEntries(drag)); for (const r of lib.runs) status.set(r.name, book.of(r)); for (const r of lib.roads) roads[`${lib.rider.code} ${r.name}`] = r.print;
    data.push({ name: lib.rider.code, hash: createHash('sha256').update(lib.runs.map((r) => r.print).sort().join()).digest('hex').slice(0, 10), setup: lib.setup, runs: lib.runs.length, drag: +([...drag.values()].reduce((a, b) => a + b, 0) / Math.max(1, drag.size)).toFixed(3) });
    if (lib.held.length) console.log(`${lib.rider.code}: ${lib.held.length} fresh runs left out. Ride them with --open, once, for a final verdict.`);
    if (lib.refused.length) console.log(`${lib.rider.code}: ${lib.refused.length} refused, see "files".`);
    if (flag('open')) for (const r of lib.runs) if (book.of(r) === 'fresh') book.note(r, 'spent', { when: new Date().toISOString().slice(0, 10), physics: physics.print });
  }
  if (!all.length) none(libs.some((l) => l.held.length));
  if (flag('thumb')) all.push(...(await rideThumbs({ root, ids: libs.map((l) => l.id), drags, prints: [...new Set(libs.flatMap((l) => l.runs.map((r) => r.print)))], weightsFile: opt('weights', '') })).map((r) => ({ ...r, status: status.get(r.run) })));
  const scores = [], names = [...new Set(all.map((r) => r.rider))], put = (js, who, set) => js.forEach((j) => { if (j.value !== undefined) scores.push({ name: `${j.id}${who ? `/${who}` : ''}`, value: +j.value.toFixed(4), spread: j.spread.map((x) => +x.toFixed(4)), n: j.n, unit: j.unit, better: j.unit === '%' ? 'higher' : 'lower', set, bias: j.bias, limit: j.limit, bar: j.bar, guess: j.guess, verdict: j.verdict }); });
  const mix = (rows) => { const s = new Set(rows.map((r) => SET[r.status])); return s.has('practice') ? 'practice' : s.has('check') ? 'check' : 'exam'; };
  console.log(`Physics ${physics.print}, commit ${git(root)}`); put(table(all, 'Everybody'), '', mix(all));
  for (const n of names) { const r = all.filter((q) => q.rider === n); put(table(r, n), n, mix(r)); }
  const exam = all.filter((r) => r.status === 'fresh'); if (exam.length) put(table(exam, 'Only the fresh runs: the fairest test there is'), 'fresh', 'exam');
  console.log(`\nDrag area that fits their rolling: ${data.map((d) => `${d.name} ${d.drag} m2`).join(', ')}. ${all.length} pieces in ${((Date.now() - t0) / 1000).toFixed(0)} s.`);
  if (flag('save')) {
    const dir = resolve(STORE, 'scores'), name = opt('save'); mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, `${name}.json`), JSON.stringify({ what: 'physics', commit: git(root), physics: physics.print, rules, data, road: roads, seed: 1, settings: { open: flag('open'), thumb: flag('thumb'), weights: flag('weights') ? createHash('sha256').update(readFileSync(opt('weights'))).digest('hex').slice(0, 10) : 'game' }, node: process.version, scores }, null, 1));
    writeFileSync(resolve(dir, `${name}.pieces.json`), JSON.stringify(all)); console.log(`Saved as ${name}.`);
  }
  if (flag('open')) book.save();
} else if (cmd === 'mark') {
  const [, id, which, as] = args; if (!['tuned', 'spent'].includes(as)) { console.error('mark <rider folder> <road number or all> <tuned|spent>'); process.exit(2); }
  const lib = loadRider(id, physics.hardware.PRESETS), hit = lib.runs.filter((r) => which === 'all' || r.road.name === `road ${which}`); for (const r of hit) book.note(r, as); book.save(); console.log(`${hit.length} runs marked ${as}`);
} else if (cmd === 'compare') {
  const [a, b] = [args[1], args[2]].map((n) => resolve(STORE, 'scores', `${n}.pieces.json`)); for (const f of [a, b]) if (!existsSync(f)) { console.error(`no saved score ${f}`); process.exit(2); }
  const [ha, hb] = [args[1], args[2]].map((n) => JSON.parse(readFileSync(resolve(STORE, 'scores', `${n}.json`), 'utf8')));
  const differ = [['the rules of the benchmark', (h) => h.rules], ['the riders', (h) => h.data.map((d) => d.name)], ['the rides', (h) => h.data.map((d) => d.hash)], ["a rider's weight, gear or other details in rider.json", (h) => h.data.map((d) => d.setup)], ['the roads', (h) => h.road]].filter(([, f]) => JSON.stringify(f(ha)) !== JSON.stringify(f(hb))).map(([w]) => w);
  if (differ.length) { console.error(`These two scores can't be compared, because more than the physics changed between them: ${differ.join('; ')}. Score both versions again (--physics <checkout> for the older one).`); process.exit(2); }
  console.log(`First column ${args[1]}, second ${args[2]}.`);
  if (ha.physics === hb.physics) console.log(ha.settings.weights === hb.settings.weights ? 'Both scores are of the same physics.' : 'Same physics, other weights for the rider.'); else if (ha.settings.weights !== hb.settings.weights) console.log('Note: the physics AND the weights given for the rider differ.');
  const limitOf = (h, id) => h.scores.find((q) => q.name === id)?.limit ?? 0;
  const [A, B] = [a, b].map((f) => JSON.parse(readFileSync(f, 'utf8'))); console.log(`${pad('', 48)}${pad(args[1].slice(0, 11), 12)}${pad(args[2].slice(0, 11), 12)}${pad('change', 9)}${pad('95 % range', 16)}verdict`);
  for (const t of TESTS) { const v = versus(t, A, B, limitOf(ha, t.id)), d = dec(t.unit); if (v) console.log(`${pad(t.say, 48)}${pad(num(t.unit === '%' ? 100 - v.from : v.from, d), 12)}${pad(num(t.unit === '%' ? 100 - v.to : v.to, d), 12)}${pad(num(v.change, d + 1), 9)}${pad(`${num(v.spread[0], d + 1)} to ${num(v.spread[1], d + 1)}`, 16)}${v.verdict}${v.turns.length && v.verdict === 'can not be told' ? `: depends on ${v.turns.join(', ')}` : ''}`); }
  console.log(`\nDrag area fitted to their rolling: ${ha.data.map((d, k) => `${d.name} ${num(d.drag, 2)}, then ${num(hb.data[k].drag, 2)} m2`).join('; ')}. A change in air drag or rolling resistance shows here, because the fit takes it out of the tests above.`);
} else if (cmd === 'check') {
  const wheel = (k, f) => ({ tweak: (hw) => { hw.wheel[k] *= f; } }), CHANGES = [['sliding friction 5 % less', wheel('muSlideBase', 0.95)], ['sliding friction 5 % more', wheel('muSlideBase', 1.05)], ['sliding friction 15 % less', wheel('muSlideBase', 0.85)], ['sliding friction 15 % more', wheel('muSlideBase', 1.15)],
    ['peak grip 25 % less', wheel('muPeak', 0.75)], ['no fading with speed', wheel('speedHalfV', 1000)], ['fades twice as fast', wheel('speedHalfV', 0.5)], ['rolling resistance x 3', wheel('crr', 3)], ['wheels half as stiff', wheel('cornerStiff', 0.5)]];
  const PICK = TESTS.filter((t) => t.kind !== 'thumb'), CORES = 4;
  if (flag('part')) { // one of the helpers: rides its share of the changes
    const part = +opt('part'), libs = load().map(allowed), go = (change, unknowns = false) => { const got = libs.map((l) => rideAll(physics, l, { change, unknowns })), d = got.flatMap((g) => [...g.drag.values()]); return Object.assign(got.flatMap((g) => g.rows), { drag: d.reduce((a, b) => a + b, 0) / Math.max(1, d.length) }); }, base = go({}, true), limits = Object.fromEntries(PICK.map((t) => [t.id, judge(t, base).limit ?? 0]));
    console.log(JSON.stringify(CHANGES.map(([name, change], i) => { if (i % CORES !== part) return null; const r = go(change); return { i, name, drag: [base.drag, r.drag], got: PICK.map((t) => versus(t, base, r, limits[t.id])) }; }).filter(Boolean)));
  } else {
    const own = load().map(allowed); if (!own.some((l) => l.runs.length)) none(own.some((l) => l.held.length));
    const { execFile } = await import('node:child_process'), got = (await Promise.all(Array.from({ length: CORES }, (_, k) => new Promise((ok, no) => { execFile(process.execPath, [fileURLToPath(import.meta.url), ...args, '--part', k], { maxBuffer: 1e8 }, (e, out) => (e ? no(e) : ok(JSON.parse(out)))); })))).flat().sort((x, y) => x.i - y.i);
    console.log(`${pad('What is changed on purpose', 30)}${PICK.map((t) => pad(t.id, 14)).join('')}drag area`);
    for (const r of got) console.log(pad(r.name, 30) + r.got.map((v) => pad(!v ? '-' : v.verdict === 'identical' ? '=' : v.verdict === 'no clear difference' ? '~' : v.verdict === 'can not be told' ? '?' : v.verdict === 'too few places' ? 'too few' : `${v.verdict} ${v.change > 0 ? '+' : ''}${num(v.change, 2)}`, 14)).join('') + `${num(r.drag[0], 2)}, then ${num(r.drag[1], 2)}`);
    console.log('\n= identical, ~ no clear difference, ? depends on what is not known about the ride. Numbers: change in error, + is worse.');
  }
} else { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0].slice(3)); }
