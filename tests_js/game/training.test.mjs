// The practice ground of the skater's trained part (spikes/controller): the hill under him in a corner, and that a training can be repeated.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGround, ensureCorners, makeCorner, PIECE } from '../../spikes/controller/corners.mjs';
import { rangeOf, versus } from '../../spikes/controller/record.mjs';
import { createSim2 } from '../../site/v3/game/skater/sim2.js';
import { PRESETS } from '../../site/v3/game/skater/hardware.js';
import { rng, ride, makeSlide, makeCornerSlide } from '../../spikes/controller/practice.mjs';

const same = (v) => Array.from({ length: PIECE }, () => v);

test('the ground goes down along the road and tips to the side the corner says, whichever way the road has turned', () => {
  for (const turn of [0, 0.02, -0.02]) {
    const g = createGround(), road = { at: g.at, y: () => 0 }, sim = createSim2(road, { hardware: PRESETS.freeride }); g.start({ k: same(turn), g: same(0.08), c: same(0.05) }); sim.place(0, 0, 0, 10);
    for (let i = 0; i < 90; i++) { sim.s.h = sim.s.psi = g.s.dir; sim.s.vx = 10 * Math.cos(g.s.dir); sim.s.vz = 10 * Math.sin(g.s.dir); sim.stepIntent(); assert.ok(Math.abs(sim.s.bank - Math.atan(0.05)) < 0.01, `bank ${sim.s.bank}`); assert.ok(Math.abs(sim.s.grade + 0.08) < 0.01, `grade ${sim.s.grade}`); g.move(sim.s.x, sim.s.z, sim.s.vx, sim.s.vz); }
    assert.ok(g.s.y < -1, 'he is lower than he was'); assert.equal(Math.sign(g.s.dir), Math.sign(turn));
  }
});

test('made-up corners are roads a skater could meet', () => {
  for (let i = 0; i < 200; i++) { const c = makeCorner(rng(i), i % 2 > 0); for (let j = 0; j < PIECE; j++) { assert.ok(Math.abs(c.k[j]) <= 0.101); assert.ok(c.g[j] >= 0.019 && c.g[j] <= 0.161); assert.ok(Math.abs(c.c[j]) <= 0.12); } }
});

test('a ride is the same whatever was ridden before it, in a corner or not', () => {
  const W = JSON.parse(readFileSync(new URL('../../spikes/controller/weights.json', import.meta.url))).weights, all = [makeSlide(1), makeCornerSlide(2), makeSlide(3), makeCornerSlide(4)], cost = (q) => ride(q, W).cost;
  const first = all.map(cost), back = all.slice().reverse().map(cost).reverse(); assert.deepEqual(back, first);
});

test('the same training twice gives the same weights, on two cores or on three', () => {
  const dir = mkdtempSync(join(tmpdir(), 'train-')), run = (cores) => { const out = join(dir, `${cores}.json`); execFileSync('node', ['spikes/controller/train.mjs', out, '1', 'spikes/controller/weights.json', '7'], { cwd: new URL('../..', import.meta.url), env: { ...process.env, CORES: cores }, stdio: 'ignore' }); return readFileSync(out, 'utf8'); };
  try { assert.equal(run('2'), run('3')); assert.equal(JSON.parse(readFileSync(join(dir, '2.record.json'))).seed, 7); } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a range that holds at no falls at all, and no verdict from too few pairs', () => {
  const [low, high] = rangeOf(0, 300); assert.equal(low, 0); assert.ok(high > 1 && high < 1.5, `${high}`); assert.deepEqual(rangeOf(300, 300), [+(100 - high).toFixed(3), 100]);
  assert.equal(versus([1.94], [1.67]).say, ''); assert.equal(versus([1], [2]).say, '');
  assert.equal(versus([1, 1, 1, 1, 1], [2, 2, 2, 2, 2]).say, 'BETTER'); assert.equal(versus([3, 3, 3, 3, 3], [2, 2, 2, 2, 2]).say, 'WORSE'); assert.equal(versus([3, 3, 3, 3, 3], [2, 2, 2, 2, 2], true).say, 'BETTER');
});

test('corners cut from other roads are cut again, the record says which were ridden, and a half training of other code stops', async () => {
  const root = new URL('../..', import.meta.url), file = new URL('spikes/controller/corners.json', root), dir = mkdtempSync(join(tmpdir(), 'train-')), run = (args, env) => execFileSync('node', args, { cwd: root, env: { ...process.env, ...env }, stdio: 'pipe' });
  try {
    await ensureCorners(); const right = readFileSync(file, 'utf8'), out = join(dir, 'a.json'), W = join(dir, 'w.json'); copyFileSync(new URL('spikes/controller/weights.json', root), W);
    writeFileSync(file, JSON.stringify({ ...JSON.parse(right), from: 'other roads', practice: [] })); run(['spikes/controller/score.mjs', W, '--rides', '50']); assert.equal(readFileSync(file, 'utf8'), right);
    const r = JSON.parse(readFileSync(join(dir, 'w.record.json'))); assert.equal(r.scored.check.rides, 50); assert.match(r.scored.check.corners, /^[0-9a-f]{12}$/); assert.ok(r.scores.every((s) => s.spread.length === 2 && s.spread[0] <= s.value && s.value <= s.spread[1]));
    const train = ['spikes/controller/train.mjs', out, '2', W, '7', 'corners']; run(train, { PART: '1' });
    const half = JSON.parse(readFileSync(`${out}.part.json`)); assert.ok(half.what.includes(r.scored.check.corners)); writeFileSync(`${out}.part.json`, JSON.stringify({ ...half, what: half.what.replace(/code \w+/, 'code other') })); assert.throws(() => run(train), /the code or the corners changed/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
