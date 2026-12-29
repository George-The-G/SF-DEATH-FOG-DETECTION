/** The gear test bench (tools/gear-lab): the material and contact models keep to the relations they are built on, and the wheel curves have the shape of a wheel's. Whether the reference wheels behave as George reports takes longer: `node tools/gear-lab/lab.mjs check`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { urethane, youngOf, lossOf, tanDelta, modulus, shiftOf, W_REF, T_REF } from '../../tools/gear-lab/urethane.mjs';
import { frictionAt, frictionTable, ROADS } from '../../tools/gear-lab/friction.mjs';
import { wheelOf, strips, press, sideForce, rolling } from '../../tools/gear-lab/wheel.mjs';
import { tabulate, read } from '../../tools/gear-lab/table.mjs';
import { WHEELS, REPORTS, KINDS } from '../../tools/gear-lab/reference.mjs';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`), D = Math.PI / 180;

test('urethane: durometer gives stiffness, rebound gives loss, warmth moves it', () => {
  near(youngOf(75) / 1e6, 7.05, 0.1, '75A'); near(youngOf(90) / 1e6, 20, 1, '90A'); assert.ok(youngOf(82) > youngOf(78));
  for (const rebound of [0.55, 0.75, 0.9]) for (const tail of [0.2, 0.5, 0.9]) near(tanDelta(urethane({ duroA: 80, rebound, tail }), W_REF, T_REF), lossOf(rebound), 0.002, `loss at the rebound test, ${rebound} ${tail}`);
  const m = urethane({ duroA: 78, rebound: 0.75 }), e = modulus(m, 1, T_REF, [0, 0]); near(e[0], m.E0, 0.02 * m.E0, 'slowly worked, it is as stiff as its durometer says');
  assert.ok(tanDelta(m, 1e6) > tanDelta(m, 1e3) && tanDelta(m, 1e6, 80) < tanDelta(m, 1e6, 20), 'lossier when worked fast, less so when warm'); assert.ok(shiftOf(60) < 1 && shiftOf(0) > 1); assert.equal(modulus(m, -50, 20, [0, 0])[1], -modulus(m, 50, 20, [0, 0])[1]);
});

test('friction: lossy urethane grips more, soft more than hard, and heat takes it away', () => {
  const at = (spec, p, v, T) => frictionAt(urethane(spec), ROADS.asphalt, p, v, T), lively = { duroA: 80, rebound: 0.9 }, dead = { duroA: 80, rebound: 0.6 };
  assert.ok(at(dead, 5e5, 1).hyst > 2 * at(lively, 5e5, 1).hyst); assert.ok(at(dead, 5e5, 1).mu > at(lively, 5e5, 1).mu); assert.ok(at({ duroA: 74, rebound: 0.9 }, 5e5, 1).mu > at({ duroA: 84, rebound: 0.9 }, 5e5, 1).mu);
  const f = at(dead, 5e5, 5); assert.ok(f.area > 0 && f.area < 0.5 && f.flash > 5, 'only a small part really touches, and it gets hot'); assert.ok(at(dead, 5e5, 5, 190).mu < 0.4 * at(dead, 5e5, 5, 20).mu, 'smeared when hot');
  const mu = frictionTable(urethane(dead), ROADS.asphalt); near(mu(5e5, 5, 20), f.mu, 0.06, 'the table reads what was worked out'); assert.ok(mu.stick(5e5) >= mu(5e5, 0.01));
});

test('wheel: the patch is Hertz\'s, a side force loads the leading lip, an offset core unloads the outer one', () => {
  const spec = { dia: 0.072, patch: 0.05, lipR: 0.001, width: 0.052, duroA: 78, rebound: 0.75, set: 0, coreDia: 0.02 }, m = urethane(spec), w = wheelOf(spec), st = strips(w, m), c = press(w, st, 240), hertz = Math.sqrt(4 * (240 / 0.05) * w.R / (Math.PI * m.E0 / 0.75));
  near(c.long / 2, hertz, 0.15 * hertz, 'half length of the patch'); near(c.kt[18] / (st.Es * (3 * Math.PI / 8 / (c.long / 2))), 1 / 3, 0.06, 'sideways a third as stiff as straight down'); near(c.centre, 0, 1e-4, 'centred'); let sum = 0; c.p.forEach((row, j) => row.forEach((p) => { sum += p * (2 * c.a[j] / row.length) * st.dy; })); near(sum, 240, 12, 'the pressure carries the load');
  assert.ok(press(w, st, 240, 200).centre < -0.002, 'toward the outside on the outside wheel'); assert.ok(press(w, st, 480).long > c.long);
  const off = wheelOf({ ...spec, set: 1, coreW: 0.025, coreDia: 0.04 }); assert.ok(press(off, strips(off, m), 240).centre > 0.001, 'an offset core carries inboard');
  assert.ok(rolling(w, st, m, 240, 8) > 0.001 && rolling(w, st, m, 240, 8) < 0.02);
});

test('wheel: side force rises, peaks and falls to a slide; more load and more speed give less', () => {
  const spec = WHEELS.usual, m = urethane(spec), w = wheelOf(spec), st = strips(w, m), mu = frictionTable(m, ROADS.asphalt), at = (a, F = 233, V = 10) => sideForce(w, st, mu, F, a * D, V);
  const small = at(1), peak = Math.max(...[8, 10, 12, 15].map((a) => at(a).muY)), slide = at(50);
  assert.ok(small.slid < 0.2 && small.muY > 0.1 && small.muY < 0.5); assert.ok(peak > 0.7 && peak < 1.5, `peak ${peak}`); assert.ok(slide.slid > 0.95 && slide.muY < 0.9 * peak && slide.muY > 0.3, `slide ${slide.muY}`); assert.ok(slide.hot > 40);
  assert.ok(at(12, 420).muY < at(12, 233).muY && at(50, 233, 18).muY < slide.muY); assert.deepEqual(at(20).muY, at(20).muY);
  for (const a of [10, 50]) { const fine = sideForce(w, st, mu, 233, a * D, 10, 1, 20, 72).muY; near(at(a).muY, fine, 0.02 * fine, `half the step along the patch, ${a} degrees`); }
  const back = at(-8), on = at(8); near(back.muY, -sideForce(w, st, mu, 233, 8 * D, 10, -1).muY, 1e-12, 'the other way is the mirror image'); assert.ok(back.muY < 0 && Math.abs(back.muY) < 1.3 && back.slid > 0 && on.muY > 0);
  for (const q of [at(0), at(8, 0), at(8, 233, 0)]) assert.equal(q.muY, 0); assert.equal(rolling(w, st, m, 0, 8), 0);
});

test('tables: what goes in comes out, and between the points it is a straight line', () => {
  const t = tabulate({ model: 'try', axes: [{ name: 'a', unit: '', values: [0, 1, 3] }, { name: 'b', unit: '', values: [10, 20] }], units: { f: 'N' } }, (a, b) => ({ f: 2 * a + b })), f = read(JSON.parse(JSON.stringify(t)), 'f');
  assert.equal(f(1, 20), 22); near(f(2, 15), 19, 1e-9, 'between'); assert.equal(f(-5, 10), 10); assert.equal(f(9, 99), 26); assert.equal(t.out.f.unit, 'N');
  const small = tabulate({ model: 'small', axes: [{ name: 'a', unit: '', values: [0, 1], mirror: true }], odd: ['push'] }, (a) => ({ push: 3.123456789e-7 * a, warm: 20 + a })); assert.equal(small.out.push.data[1], 3.12346e-7); assert.equal(read(small, 'push')(-1), -3.12346e-7); assert.equal(read(small, 'warm')(-1), 21); assert.equal(read(small, 'push')(0), 0);
  assert.throws(() => tabulate({ model: 'bad', axes: [{ name: 'a', unit: '', values: [0, 1] }] }, (a) => ({ f: a ? NaN : 1 })), /f is NaN at a 1/); assert.throws(() => tabulate({ model: 'bad', axes: [{ name: 'a', unit: '', values: [1, 1] }] }, () => ({ f: 1 })), /must rise/); assert.throws(() => tabulate({ model: 'bad', axes: [{ name: 'a', unit: '', values: [0, 1] }] }, (a) => (a ? {} : { f: 1 })), /undefined/); assert.throws(() => read(small, 'nope'));
  for (const r of REPORTS) assert.ok(r.says && typeof r.ask === 'function' && KINDS[r.kind], r.says); for (const k in WHEELS) assert.ok(WHEELS[k].name && WHEELS[k].duroA);
});
