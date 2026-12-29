// The physics benchmark on made-up rides, where the right answer is known. No real recording is needed or kept here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { loadPhysics, ROOT } from '../../tools/physics-bench/physics.mjs';
import { madeUpRoad, rideDown, toCsv, dice } from '../../tools/physics-bench/synth.mjs';
import { loadRider, ledger, boardOf, tidy } from '../../tools/physics-bench/library.mjs';
import { rideAll, judge, versus, placed, TESTS } from '../../tools/physics-bench/score.mjs';
import { mean, pieces } from '../../tools/physics-bench/events.mjs';

const P = await loadPhysics(), road = madeUpRoad(), store = mkdtempSync(resolve(tmpdir(), 'bench-')), T = (id) => TESTS.find((t) => t.id === id);
const put = (rider, files, more = {}) => { mkdirSync(resolve(store, rider), { recursive: true }); for (const f in files) writeFileSync(resolve(store, rider, f), files[f]); writeFileSync(resolve(store, rider, 'rider.json'), JSON.stringify({ code: 'Test', mass: 91, ...more })); return loadRider(rider, P.hardware.PRESETS, { store }); };
const cli = (own) => (...a) => { const r = spawnSync(process.execPath, [resolve(ROOT, 'tools/physics-bench/bench.mjs'), ...a], { env: { ...process.env, PHYSICS_BENCH_DATA: own } }); return `${r.stdout}${r.stderr}`; };
const rides = [1, 2, 3].map((seed) => rideDown(P, road, { seed, spec: P.hardware.PRESETS.ryan_zm1 }).rows), csv = (k, o = {}) => toCsv(rides[k], { seed: k + 1, start: `2020-01-0${k + 1}T10:00:00Z`, ...o });
const good = put('good', { 'secret-place.csv': csv(0), 'b.csv': csv(1, { up: [0, 1] }), 'c.csv': csv(2) }, { airC: { '2020-01-01T10': 18, '2020-01-02T10': 18, '2020-01-03T10': 18 } }), base = rideAll(P, good);

test('the physics that made a ride scores as right', () => {
  assert.equal(good.runs.length, 3); const slide = judge(T('slide.speed'), base.rows), roll = judge(T('roll.speed'), base.rows);
  assert.ok(slide.n > 30 && slide.value < 1.2 && !slide.leans && slide.value <= slide.bar, JSON.stringify(slide)); // not the verdict: whether three rides also beat a guess is chance, about every other set of made-up rides does
  assert.ok(roll.value < 1 && !roll.leans && roll.beats, JSON.stringify(roll));
  for (const d of base.drag.values()) assert.ok(Math.abs(d - 0.33) < 0.04, `drag ${d}`);
});

test('physics that is wrong on purpose scores worse, and a change too small to tell is not rewarded', () => {
  const limit = judge(T('slide.speed'), base.rows).limit, v = (tweak) => versus(T('slide.speed'), base.rows, rideAll(P, good, { change: { tweak }, unknowns: false }).rows, limit);
  assert.equal(v((hw) => { hw.wheel.muSlideBase *= 0.8; }).verdict, 'worse'); assert.equal(v((hw) => { hw.wheel.speedHalfV *= 1000; }).verdict, 'worse');
  assert.notEqual(v((hw) => { hw.wheel.muSlideBase *= 1.25; }).verdict, 'better');
  assert.equal(v((hw) => { hw.wheel.muSlideBase *= 1.03; }).verdict, 'no clear difference'); assert.equal(v(null).verdict, 'identical');
});

test('the same input gives the same numbers', () => { const again = rideAll(P, good); assert.deepEqual(again.rows.map((r) => r.off), base.rows.map((r) => r.off)); });

test('the angle and the speed are brought to the same clock', () => { for (const r of good.runs) assert.ok(Math.abs(r.delay) < 0.16); const s = base.rows.filter((r) => r.kind === 'slide'); assert.ok(s.every((r) => r.sure)); assert.ok(Math.abs(mean(s.map((r) => r.slip)) - 44) < 5); });

test('bad files are refused with a reason, and the good ones beside them still count', () => {
  const fast = rides[0].map((r) => ({ ...r, t: r.t / 3, v: r.v * 3 })), lines = csv(0).split('\n'), motor = rides[0].map((r) => ({ ...r, y: 200 + r.s * 0.002 - (r.t < 20 ? 0 : 20) }));
  const lib = put('bad', { 'a.csv': csv(0), 'again.csv': csv(0), 'text.csv': 'hello', 'short.csv': lines.slice(0, 200).join('\n'), 'slow.csv': lines.filter((_, i) => i < 4 || i % 10 === 0).join('\n'), 'car.csv': toCsv(fast, { start: '2020-02-01T10:00:00Z' }),
    'unit.csv': toCsv(rides[1].map((r) => ({ ...r, v: r.v * 0.62 })), { start: '2020-03-01T10:00:00Z' }), 'motor.csv': toCsv(motor, { start: '2020-04-01T10:00:00Z', lat0: 38 }), 'nofix.csv': [...lines.slice(0, 4), '1,2020-05-01T10:00:00Z,0,0,0,,0,0,1,0,0,0'].join('\n') });
  const why = lib.refused.flatMap((r) => r.why).join('\n'); assert.equal(lib.runs.length, 1, why);
  for (const re of [/not a RaceBox/, /usable lines/, /samples a second/, /car or a motorbike/, /speed and position disagree/, /already here/]) assert.match(why, re);
  assert.match(why, /more speed than the hill gives|no ride downhill/);
});

test('a hole in the recording is not scored', () => {
  const l = csv(0).split('\n'), n = 4 + Math.round(58.5 / 0.04), lib = put('hole', { 'a.csv': [...l.slice(0, n), ...l.slice(n + 20)].join('\n') }), [r] = lib.runs; assert.ok(r.holes.length === 1 && r.warn.length);
const cut = pieces(r), [a, b] = r.holes[0]; assert.ok(cut.length < pieces({ ...r, holes: [] }).length); assert.ok(cut.every((p) => p.t1 <= a || p.from >= b));
});

test('two unknown roads with the same name are kept apart', () => { const lib = put('twins', { 'a.csv': csv(0), 'b.csv': csv(1, { lat0: 38 }) }); assert.equal(lib.runs.length, 2); assert.equal(lib.roads.length, 2); });

test('grip numbers can not be slipped in with the gear', () => { assert.throws(() => boardOf({ wheels: { muPeak: 1 } }, P.hardware.PRESETS), /grip/); assert.throws(() => boardOf({ like: 'nothing' }, P.hardware.PRESETS), /preset/); assert.equal(boardOf({ wheels: { diameterMm: 70 } }, P.hardware.PRESETS).wheels.diameter, 0.07); });

test('a fresh ride is only ridden with --open, once, and nothing printed says where or when', () => {
  const own = mkdtempSync(resolve(tmpdir(), 'bench-')), run = cli(own);
  const f = resolve(store, 'good', 'secret-place.csv'); assert.match(run('add', 'someone', f), /1 files copied/);
  const files = run('files'), held = run('run'), broken = run('check'), open = run('run', '--open', '--save', 'one'), after = run('files');
  assert.match(files, /fresh/); assert.match(held, /1 fresh runs left out/); assert.match(held, /Nothing to score.*mark/); assert.match(broken, /Nothing to score/); assert.match(open, /Only the fresh runs/); assert.match(after, /spent/); assert.equal(ledger(own).of(good.runs.find((r) => r.name.endsWith('run 1'))), 'spent');
  for (const out of [files, held, open, after]) assert.doesNotMatch(out, /secret|2020|Made up|37\.2/i);
  assert.match(run('compare', 'one', 'one'), /identical/);
});

/** The file with every line changed by `f(columns, number)`; null drops the line. */
const edit = (text, f, head = (h) => h) => { const l = text.split('\n'); return [...l.slice(0, 3), head(l[3]), ...l.slice(4).map((q, i) => f(q.split(','), i)).filter(Boolean).map((q) => q.join(','))].join('\n'); };
const later = (s) => (q, i) => { if (i > 1500) q[1] = new Date(Date.parse(q[1]) + s * 1000).toISOString(); return q; };

test('height in the wrong unit and a wrong weight are noticed', () => {
  const feet = put('feet', { 'a.csv': edit(csv(0), (q) => { q[4] = q[4] * 3.28; return q; }) }); assert.equal(feet.runs.length, 0); assert.match(feet.refused[0].why.join(), /drag area.*wrong unit/);
  const heavy = put('heavy', { 'a.csv': csv(0) }, { mass: 190 }); assert.match([...heavy.refused.flatMap((r) => r.why), ...heavy.runs.flatMap((r) => r.warn)].join(), /drag area/); assert.ok(good.runs.every((r) => !r.warn.some((w) => /drag area/.test(w))));
});

test('a clock that jumps cuts the file, forwards by a year or back by 10 s', () => { for (const s of [3.15e7, -10]) { const lib = put(`clock${s < 0 ? 'back' : ''}`, { 'a.csv': edit(csv(0), later(s)) }); assert.equal(lib.runs.length, 2); assert.match(lib.runs[0].warn.join(), /clock jumps once/); } });

test('a leap of the position becomes a hole, swapped coordinates are refused', () => {
  const [r] = put('leap', { 'a.csv': edit(csv(0), (q, i) => { if (i > 1500 && i < 1550) q[2] = +q[2] + 0.00055; return q; }) }).runs; assert.equal(r.holes.length, 1); assert.ok(r.holes[0][1] - r.holes[0][0] > 1.9); assert.match(r.warn.join(), /position leaps/);
  assert.throws(() => tidy(edit(csv(0), (q) => { [q[2], q[3]] = [q[3], q[2]]; return q; })), /swapped/); assert.equal(tidy(csv(0)).notes.length, 0);
});

test('lines with a value missing are left out, and a file without a gyro is used without angles', () => {
  const [a] = put('blank', { 'a.csv': edit(csv(0), (q, i) => { if (i % 20 === 0) q[i % 40 ? 4 : 11] = ''; return q; }) }).runs; assert.ok(a.gyro); assert.match(a.warn.join(), /5 % of the lines/);
  const [b] = put('nogyro', { 'a.csv': edit(csv(0), (q) => q.slice(0, 9), (h) => h.split(',').slice(0, 9).join(',')) }).runs; assert.equal(b.gyro, false); assert.match(b.warn.join(), /no gyro/);
  const [c] = put('fast', { 'a.csv': edit(csv(0), (q) => { q[5] = q[5] * 1.04; return q; }) }).runs; assert.match(c.warn.join(), /speed and position disagree by -/);
});

test('the same ride in mph is the same ride, also for the ledger', () => {
  const mph = edit(csv(0), (q) => { q[5] = (q[5] / 1.609344).toFixed(2); return q; }, (h) => h.replace('km/h', 'mph')), both = put('mph', { 'a.csv': csv(0), 'b.csv': mph }); assert.equal(both.runs.length, 1); assert.match(both.refused[0].why[0], /already here/);
  const own = mkdtempSync(resolve(tmpdir(), 'bench-')), book = ledger(own); book.note(good.runs.find((r) => r.name.endsWith('run 1')), 'spent'); book.save(); assert.equal(ledger(own).of(put('mph2', { 'b.csv': mph }).runs[0]), 'spent'); assert.equal(ledger(own).of(good.runs[1]), 'fresh');
});

test('compare refuses when a rider or a road changed, and names it', () => {
  const own = mkdtempSync(resolve(tmpdir(), 'bench-')), run = cli(own), f = resolve(own, 'r', 'rider.json'), one = resolve(store, 'good', 'b.csv'); run('add', 'r', one, resolve(store, 'good', 'c.csv')); run('mark', 'r', 'all', 'spent'); run('run', '--save', 'a');
  writeFileSync(f, JSON.stringify({ code: 'Rider 1', mass: 95 })); run('run', '--save', 'b'); const w = run('compare', 'a', 'b'); assert.match(w, /can't be compared.*weight/); assert.doesNotMatch(w, /roads/);
  run('add', 'r', resolve(store, 'good', 'secret-place.csv')); run('mark', 'r', 'all', 'spent'); run('run', '--save', 'c'); assert.match(run('compare', 'b', 'c'), /the rides; the roads/);
  assert.match(run('compare', 'c', 'c'), /Drag area/);
  writeFileSync(f, '{ broken'); assert.match(run('files'), /LEFT OUT, rider.json of r can't be read/); assert.match(run('run'), /no recording was accepted/); assert.match(run('run', '--save', '../x'), /name of a score/); assert.match(run('run', '--rider', 'nobody'), /no rider nobody/); assert.match(run('add', 'x', 'nowhere.csv'), /no file nowhere/); assert.match(run('add'), /folder name/);
});

test('few places give no verdict, and equal versions seldom get one', () => {
  const rnd = dice(5), bell = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd()), make = (places) => placed(Array.from({ length: places * 3 }, (_, i) => ({ key: `${i}`, kind: 'slide', rider: 'T', road: 'x', run: `${i % 3}`, s: Math.floor(i / 3) * 100, real: -10 + bell(), dur: 1, moved: {}, off: 0 })));
  const noisy = (rows) => { const by = {}; return rows.map((r) => ({ ...r, off: (by[r.place] ??= 2 * bell()) + bell() })); };
  assert.match(judge(T('slide.speed'), noisy(make(6))).verdict, /too few/); assert.equal(versus(T('slide.speed'), noisy(make(6)), noisy(make(6))).verdict, 'too few places');
  let said = 0; for (let k = 0; k < 100; k++) { const a = make(10); if (['better', 'worse'].includes(versus(T('slide.speed'), noisy(a), noisy(a)).verdict)) said++; } assert.ok(said <= 11, `${said} of 100`);
});
