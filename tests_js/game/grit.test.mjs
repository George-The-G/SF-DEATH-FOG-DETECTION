/** The short bumps under each wheel (skater/grit.js): the same everywhere, softer on big and soft wheels, only where a road is rough. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { gritUnder, costOf, sinks, young, lumpAt, GRIT } from '../../site/v3/game/skater/grit.js';
import { mountBoard, PRESETS } from '../../site/v3/game/skater/hardware.js';
import * as W0 from '../../site/v3/game/skater/workshop.js';
import { baseOf } from '../../site/v3/game/open/settings.js';
import { measure } from '../../tools/gear-test/moving.mjs';
import { partsOf } from '../../tools/gear-lab/mass.mjs';

const { specOf, freshBuild, wheelShape, lipped, packOwn, unpack, soundOwn, PACKED, KEPT } = W0;

const W = { radius: 0.036, patch: 0.044, duroA: 78 }, many = (f) => { let n = 0; for (let i = 0; i < 4000; i++) n += f(i * 0.31, (i % 41) * 1.7); return n / 4000; };

test('a wheel meets the same bumps however the way is cut up', () => {
  for (const [x, z] of [[3, 2], [-40.3, 8.8], [51234.5, -20111.25]]) {
    const c = Math.cos(0.7), n = Math.sin(0.7), at = (a, go) => gritUnder(x + a * c, z + a * n, c, n, go, W, 225); let parts = 0; for (let i = 0; i < 40; i++) parts += at(i * 0.025, 0.025) / 40;
    let whole = 0; for (let i = 0; i < 80; i++) whole += at(i * 0.0125, 0.0125) / 80; assert.ok(Math.abs(parts - whole) < 2e-5, `${parts} ${whole}`); assert.equal(at(0, 0.03), at(0, 0.03));
  }
});

test('lumps lift a wheel by millimetres, less where the urethane is soft', () => {
  const high = (w, N = 225) => many((x, z) => gritUnder(x, z, 1, 0, 0.03, w, N)); assert.ok(high(W) > 0 && high(W) < 0.002, `${high(W)}`);
  assert.ok(high({ ...W, duroA: 92 }) > high(W)); assert.ok(high(W, 500) < high(W)); assert.ok(young(92) > 2 * young(78)); assert.ok(Math.abs(sinks(78, 225, 0.044) - 0.0006) < 0.0001);
});

test('a rough road takes less from big, soft wheels', () => {
  assert.equal(costOf({ radius: 0.036, patch: 0.052, duroA: 78 }), 1); const c = (d, u) => costOf({ radius: d / 2000, patch: 0.044, duroA: u }); assert.ok(c(80, 78) < 0.9 * c(65, 78)); assert.ok(c(72, 90) > 1.1 * c(72, 76));
});

test('an offset core puts the wheel further out, as its parts say; ready-made boards stay as they were', () => {
  for (const k of ['none', 'single', 'double']) for (const core of [-60, 0, 60, 100]) { const b = freshBuild(k); b.wheels.core = core; const t = mountBoard(specOf(b)).front.trackWidth; assert.ok(Math.abs(t - 2 * partsOf(b, {}).trucks[0].out) < 0.004, `${k} ${core} ${t}`); }
  const p = PRESETS.ryan_zm1; assert.equal(mountBoard(p).front.trackWidth, p.front.hangerWidth + p.wheels.contactPatch);
});

test('on bad pavement a wide board shimmies clearly less than a narrow one', () => {
  const at = (hanger) => { const s = baseOf('single'); s.build.front.hanger = s.build.rear.hanger = hanger; return measure(s).roughShimmy; }; const a = at(105), b = at(180); assert.ok(b < 0.85 * a, `${a} ${b}`);
});

test('a wheel left alone has the usual shape, a deeper or narrower ring gives more', () => {
  for (const k of ['none', 'single', 'double']) { const w = freshBuild(k).wheels, q = wheelShape(w); assert.equal(q.flex, 1, k); assert.equal(q.deep, 1); assert.equal(q.heavy, 1); }
  const w = freshBuild('single').wheels, at = (o) => wheelShape({ ...w, ...o }), hw = (o) => { const b = freshBuild('single'); Object.assign(b.wheels, o); return mountBoard(specOf(b)); };
  assert.ok(at({ coreDia: 46 }).flex < 1 && at({ coreDia: 28 }).flex > 1); assert.ok(at({ width: 70 }).flex < 1 && at({ width: 70 }).heavy > 1); assert.ok(at({ coreW: 45 }).centerOut > at({ coreW: 20 }).centerOut);
  assert.ok(hw({ coreW: 45 }).front.trackWidth > hw({ coreW: 20 }).front.trackWidth); assert.ok(hw({ coreDia: 46 }).wheel.onRough > hw({ coreDia: 32 }).wheel.onRough);
  const lip = (r) => hw({ lipR: r }).wheel, r = [0, 1.5, 4, 5, 8, 12].map(lip); for (const q of r) for (const k of ['muPeak', 'muSlideBase', 'alphaPeakRad']) assert.ok(Math.abs(q[k] / r[3][k] - 1) < 0.06, `${k}: an edge radius changes little (tools/gear-lab/lips_lab.mjs)`);
  for (const lip of ['square', 'thin_square', 'beveled', 'round']) { const b = freshBuild('single'); b.wheels.lip = lip; Object.assign(b.wheels, lipped(b.wheels)); const a = specOf(b), c = structuredClone(a); delete c.wheels.lipR; assert.deepEqual(mountBoard(a).wheel, mountBoard(c).wheel, `${lip} at its own edge radius is the lip as it was`); }
});

test('a board kept before the shape of its wheels counted still loads, with the usual shape', () => {
  const OLD = KEPT[0]; assert.equal(OLD, 59); assert.equal(KEPT.at(-1), PACKED); for (const k of ['none', 'single', 'double']) { const b = freshBuild(k), now = packOwn({ lb: 190, build: b }), old = now.slice(0, 2 + OLD); assert.ok(!soundOwn(old), 'an old page is told to reload, not checked on another ride'); assert.ok(soundOwn(now)); assert.ok(!soundOwn(now.slice(0, -1))); assert.deepEqual(specOf(unpack(old.slice(2)), 190), specOf(unpack(now.slice(2)), 190)); }
  const b = freshBuild('single'); Object.assign(b.wheels, { width: 60, lipR: 2, coreDia: 40, coreW: 35 }); const w = unpack(packOwn({ lb: 190, build: b }).slice(2)).wheels; assert.deepEqual([w.width, w.lipR, w.coreDia, w.coreW], [60, 2, 40, 35]);
});

test('a lump is drawn where the wheel meets it', () => {
  let n = 0; for (let i = 0; i < 60; i++) for (let k = 0; k < 60; k++) { const q = lumpAt(i, k); if (!q || q.high < 0.003) continue; n++; const at = (x) => gritUnder(x, q.z, 1, 0, 0.002, { radius: 0.036, patch: 0.01, duroA: 90 }, 50); assert.ok(at(q.x) > q.high - 0.0008 - GRIT.waves.reduce((m, w) => m + w[2], 0), `${i} ${k}`); }
  assert.ok(n > 500);
});
