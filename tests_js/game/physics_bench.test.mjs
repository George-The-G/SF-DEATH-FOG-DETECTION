// The physics benchmark on made-up rides, where the right answer is known. No real recording is needed or kept here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { loadPhysics, ROOT } from '../../tools/physics-bench/physics.mjs';
import { madeUpRoad, rideDown, toCsv } from '../../tools/physics-bench/synth.mjs';
import { loadRider, ledger, boardOf } from '../../tools/physics-bench/library.mjs';
import { rideAll, judge, versus, TESTS } from '../../tools/physics-bench/score.mjs';
import { mean, pieces } from '../../tools/physics-bench/events.mjs';

const P = await loadPhysics(), road = madeUpRoad(), store = mkdtempSync(resolve(tmpdir(), 'bench-')), T = (id) => TESTS.find((t) => t.id === id);
const put = (rider, files, more = {}) => { mkdirSync(resolve(store, rider), { recursive: true }); for (const f in files) writeFileSync(resolve(store, rider, f), files[f]); writeFileSync(resolve(store, rider, 'rider.json'), JSON.stringify({ code: 'Test', mass: 91, ...more })); return loadRider(rider, P.hardware.PRESETS, { store }); };
const rides = [1, 2, 3].map((seed) => rideDown(P, road, { seed, spec: P.hardware.PRESETS.ryan_zm1 }).rows), csv = (k, o = {}) => toCsv(rides[k], { seed: k + 1, start: `2020-01-0${k + 1}T10:00:00Z`, ...o });
const good = put('good', { 'secret-place.csv': csv(0), 'b.csv': csv(1, { up: [0, 1] }), 'c.csv': csv(2) }, { airC: { '2020-01-01T10': 18, '2020-01-02T10': 18, '2020-01-03T10': 18 } }), base = rideAll(P, good);

test('the physics that made a ride scores as right', () => {
  assert.equal(good.runs.length, 3); const slide = judge(T('slide.speed'), base.rows), roll = judge(T('roll.speed'), base.rows);
  assert.ok(slide.n > 30 && slide.value < 1.2 && !slide.leans && slide.verdict === 'good', JSON.stringify(slide));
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

test('the angle and the speed are brought to the same clock', () => { for (const r of good.runs) assert.ok(Math.abs(r.delay) < 0.12); const s = base.rows.filter((r) => r.kind === 'slide'); assert.ok(s.every((r) => r.sure)); assert.ok(Math.abs(mean(s.map((r) => r.slip)) - 44) < 5); });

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
  const own = mkdtempSync(resolve(tmpdir(), 'bench-')), run = (...a) => execFileSync(process.execPath, [resolve(ROOT, 'tools/physics-bench/bench.mjs'), ...a], { env: { ...process.env, PHYSICS_BENCH_DATA: own } }).toString();
  const f = resolve(store, 'good', 'secret-place.csv'); assert.match(run('add', 'someone', f), /1 files copied/);
  const files = run('files'), held = run('run'), open = run('run', '--open', '--save', 'one'), after = run('files');
  assert.match(files, /fresh/); assert.match(held, /1 fresh runs left out/); assert.match(open, /Only the fresh runs/); assert.match(after, /spent/); assert.equal(ledger(own).of(good.runs.find((r) => r.name.endsWith('run 1')).print), 'spent');
  for (const out of [files, held, open, after]) assert.doesNotMatch(out, /secret|2020|Made up|37\.2/i);
  assert.match(run('compare', 'one', 'one'), /identical/);
});
