/** Wheels with drawn cores (tools/gear-lab/core3d.mjs): the round-wheel solver against the textbook and against the large-deformation slice, cores that bend, and spokes solved all the way round. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { section, factor, backsolve, wheelOn, contact, spoked, waves, give } from '../../tools/gear-lab/core3d.mjs';
import { BULK } from '../../tools/gear-lab/solid.mjs';
import { SHAPES, SPOKED, drawn } from '../../tools/gear-lab/core_shapes.mjs';
import { wheelOf } from '../../tools/gear-lab/wheel.mjs';
import { shapeOf } from '../../tools/gear-lab/wheel3d.mjs';
import { solvedOf } from '../../tools/gear-lab/wheel3d_store.mjs';
import { WHEELS } from '../../tools/gear-lab/reference.mjs';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`), ROUGH = { step: 1.4, reach: 9.8, tol: 3e-4, mesh: { lip: 1.6, most: 4.5, deep: 4 } };

test('core shapes: every drawing makes a sound section, and a core too wide for its wheel is refused', () => {
  for (const [k, { w }] of Object.entries({ ...SHAPES, ...SPOKED })) { const m = section(w, { lip: 1.1, most: 3.2, deep: 5 }); assert.doesNotThrow(() => factor(m, 3), k); assert.ok(m.held.some((v, i) => v && m.used[i]), `${k}: held at the bearings`); near(m.line.reduce((a, b) => a + b, 0), 2 * m.top.at(-1).y, 1e-9, `${k}: the running surface's shares add up to its width`); }
  assert.throws(() => section(drawn({ width: 60 })), /wider than the wheel/); assert.throws(() => section(drawn({ width: 55.6 })), /60 degrees/);
});

test('core shapes: a ring pressed evenly gives as the textbook\'s thick tube does', () => {
  /* the give is symmetric and falls with every wave */
  const m = section({ R: 36, patch: 50, lipR: 0, width: 50, core: { dia: 40, width: 50, ratio: Infinity } }, { lip: 1.6, most: 5, deep: 4 }), S = 3 * m.nx, mid = 3 * ((m.nx - 1) / 2); let last = Infinity;
  for (const n of [2, 5, 13, 40, 120]) { const g = give(m, n); let off = 0; for (let i = 0; i < S; i++) for (let j = 0; j < i; j++) off = Math.max(off, Math.abs(g[i * S + j] - g[j * S + i])); near(off, 0, 1e-12, 'symmetric'); assert.ok(g[mid * S + mid] > 0 && g[mid * S + mid] < last, `wave ${n} gives less than the one before`); last = g[mid * S + mid]; }
  /* wave 0: even pressure on a tube bonded to a rigid core, so long that its middle can't move lengthwise (urethane squeezes out toward ends as far as 100 mm away) */
  const long = section({ R: 36, patch: 2400, lipR: 0, width: 2400, core: { dia: 40, width: 2400, ratio: Infinity } }, { lip: 50, most: 50, deep: 6 }), x = new Float64Array(3 * long.n); for (let j = 0; j < long.nx; j++) x[3 * long.id(j, long.nr - 1)] = -36 * long.line[j]; backsolve(factor(long, 0), x);
  const G = 1 / 3, lam = BULK - 2 * G / 3, a = 20, b = 36, A = 1 / (2 * (lam + G) + 2 * G * a * a / (b * b)), want = -A * (b - a * a / b), got = x[3 * long.id((long.nx - 1) / 2, long.nr - 1)]; // u = A (r - a^2 / r), the pressure at b being 2 (lam + G) A + 2 G A a^2 / b^2
  near(got, want, 0.01 * Math.abs(want), 'thick tube on a rigid core');
});

test('core shapes: on the old rigid block it agrees with the large-deformation slice', () => {
  const s = shapeOf(wheelOf(WHEELS.usual)), t = solvedOf(wheelOf(WHEELS.usual)), { on } = wheelOn({ R: s.R, patch: s.patch, lipR: s.lipR, width: s.width, core: { dia: s.coreDia, width: s.coreW, y: s.set * (s.width - s.coreW) / 2, ratio: Infinity } }, ROUGH), sink = t.sinks[0].sink, states = t.sinks[0].states.filter((v) => v.shove <= 0).sort((a, b) => b.shove - a.shove).slice(0, 5);
  for (const x of states) { const g = on.to(sink, x.shove), mid = x.line.reduce((n, v, j) => n + v * t.dy[j] * t.y[j], 0) / x.Fz; near(g.Fz, x.Fz, 0.07 * x.Fz, `load at shove ${x.shove}`); near(g.Fy, x.Fy, 0.06 * x.Fz, 'side force'); near(g.centre, mid, 1, 'middle of the load, mm'); }
});

test('core shapes: contact keeps its rules, and the road carries what it is asked to', () => {
  const { m, on } = wheelOn(SHAPES.valley3.w, ROUGH), s = on.carry(28), rows = on.across(); near(s.Fz, 28, 0.06, 'load'); near(rows.reduce((n, r) => n + r.load, 0), s.Fz, 1e-6, 'rows add up'); near(s.Fy, 0, 0.02 * s.Fz, 'a centred core pushes neither way');
  const p = on.carry(28, -2); assert.ok(p.Fy > 0.3 * p.Fz && p.centre < -3, 'pushed away from the board the load goes to the outboard lip');
  for (let q = 0; q < on.pt.length; q++) { const [x, y, z] = on.f.subarray(3 * q, 3 * q + 3); assert.ok(z >= 0 && Math.hypot(x, y) <= 1.5 * z * (1 + 1e-9), 'presses only, and holds no more than friction'); if (z > 0) near(on.pt[q].z - p.sink + on.u[3 * q + 2], 0, 2e-3, 'a pressed point lies on the road'); }
  assert.equal(m.w, SHAPES.valley3.w); assert.ok(waves(300).at(-1) === 300);
});

test('core shapes: a bigger, wider or stiffer core gives less, and width holds the lip', () => {
  const of = (w) => { const { m, gives, on } = wheelOn(w, ROUGH), lip = contact(m, gives, { step: ROUGH.step, reach: ROUGH.reach, tol: ROUGH.tol, only: (y) => y < -18 }).to(0.4); return { sink: on.carry(28).sink, lip: lip.Fz }; }, base = of(SHAPES.base.w), big = of(SHAPES.dia52.w), thin = of(SHAPES.width26.w), soft = of(SHAPES['gpa0.1'].w), alu = of(SHAPES.gpa70.w);
  assert.ok(big.sink < 0.85 * base.sink, 'bigger'); assert.ok(thin.sink > 1.1 * base.sink && thin.lip < 0.8 * base.lip, 'narrower, and its lip gives way'); assert.ok(soft.sink > 1.1 * base.sink, 'a core of hard urethane'); near(alu.sink, base.sink, 0.03 * base.sink, 'plastic is as good as aluminium');
});

test('core shapes: spokes that are no spokes change nothing, and a disc of half the plastic comes out as one solved that way', () => {
  const { m, on } = wheelOn(SPOKED.three.w, ROUGH); on.carry(28); const top = 6, F = on.forces(top), edge = 3 * m.id((m.nx - 1) / 2, m.nr - 1), same = spoked(m, { n: 3, top, like: () => 1 }).solve(F); assert.ok(same.extra.every((v) => v.every((x) => Math.abs(x) < 1e-12)));
  const half = spoked(m, { n: 3, top, like: () => 0.5, tol: 1e-7 }).solve(F), thin = section({ ...SPOKED.three.w, core: { ...SPOKED.three.w.core, fill: SPOKED.three.w.core.fill / 2 } }, ROUGH.mesh);
  for (const n of [0, 1, 3, 6]) { const x = new Float64Array(3 * m.n); for (let j = 0; j < m.nx; j++) for (let a = 0; a < (n ? 3 : 2); a++) x[3 * m.id(j, m.nr - 1) + a] = F[n][3 * j + a] / (n ? 1 : 2); backsolve(factor(thin, n), x); near(half.U[n][edge], x[edge], 1e-5 * Math.abs(x[edge]) + 1e-9, `wave ${n}`); }
  const u = (at) => spoked(m, { n: 3, at, top: 15 }).extra(on.forces(15)).reduce((s, v) => s + v[3 * ((m.nx - 1) / 2)], 0); assert.ok(u(0.5) < u(0), 'outward is up, so: between two spokes the wheel gives more');
});

test('core shapes: the air between spokes is soft enough not to hold the rim up, and an unfinished answer is an error', () => {
  const { m, on } = wheelOn(SPOKED.threeBig.w, ROUGH); on.carry(28); const top = 8, F = on.forces(top), mid = 3 * ((m.nx - 1) / 2), u = (opt) => spoked(m, { n: 3, at: 0.5, top, ...opt }).extra(F).reduce((s, v) => s + v[mid], 0), usual = u({});
  near(u({ air: 3e-5 }), usual, 0.04 * Math.abs(usual), 'thinner air changes little'); assert.ok(Math.abs(u({ air: 1e-2 })) < 0.8 * Math.abs(usual), 'air of a hundredth of the plastic would carry the rim');
  assert.throws(() => u({ most: 20 }), /did not settle/);
});

test('core shapes: on a road that is lower in the middle the wheel still carries what it is asked to, or says that it can\'t', () => {
  const m = section(SHAPES.base.w, ROUGH.mesh), gives = new Map(waves(Math.round(6 * Math.PI * 36 / ROUGH.step)).map((n) => [n, give(m, n)])), over = (deep) => contact(m, gives, { step: ROUGH.step, reach: ROUGH.reach, tol: ROUGH.tol, road: (y) => deep * Math.max(0, 1 - (y / 26) ** 2) });
  const flat = over(0).carry(10).sink; for (const F of [10, 28]) { const s = over(0.5).carry(F); assert.ok(s, `settles at ${F}`); near(s.Fz, F, 0.003 * F, 'load'); if (F === 10) assert.ok(s.sink > flat, 'and sinks deeper than on flat road'); }
  assert.equal(contact(m, gives, { step: ROUGH.step, reach: ROUGH.reach, tol: ROUGH.tol, only: () => false }).carry(28), null, 'no road, no answer');
});

test('core shapes: the outer and the inner lip may differ: a pair of equals changes nothing, and swapped sides give the mirror image', () => {
  const c = { width: 30 }, pair = (k) => { const a = { lipR: 1.5, patch: 52, lipThick: 6 }, b = { lipR: 9, patch: 40, lipThick: 11 }, o = {}; for (const n in a) o[n] = k ? [b[n], a[n]] : [a[n], b[n]]; return drawn(c, o); }, one = section(drawn(c, { lipThick: 6 }), ROUGH.mesh), same = section(drawn(c, { patch: [52, 52], lipR: [1.5, 1.5], lipThick: [6, 6] }), ROUGH.mesh);
  assert.deepEqual([same.top, same.Y, same.Q], [one.top, one.Y, one.Q]);
  const [a, b] = [0, 1].map((k) => { const { m, on } = wheelOn(pair(k), ROUGH), s = on.carry(28, k ? 1.5 : -1.5); return { m, s }; }); assert.ok(a.m.top[0].drop < 1 && a.m.top.at(-1).drop > 1, 'the first of a pair is the outer lip');
  near(a.s.sink, b.s.sink, 2e-3 * a.s.sink, 'sink'); near(a.s.Fy, -b.s.Fy, 0.01 * a.s.Fz, 'side force'); near(a.s.centre, -b.s.centre, 0.05, 'middle of the load, mm');
  assert.throws(() => section(drawn({ width: 53 }, { lipR: [1.5, 1.5], patch: [52, 40] })), /20\.0|21\.3/);
});
