/** The wheel's running surface solved in 3D (tools/gear-lab/wheel3d.mjs): the slice is a sound mesh for every reference wheel, a small solve presses and pushes as rubber does, and the stored tables hand the wheel model a footprint that carries its load. The Hertz check on the full mesh takes half a minute: `node tools/gear-lab/wheel3d_lab.mjs hertz`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { WHEELS } from '../../tools/gear-lab/reference.mjs';
import { wheelOf, strips, press, sideForce, SKIN } from '../../tools/gear-lab/wheel.mjs';
import { urethane } from '../../tools/gear-lab/urethane.mjs';
import { frictionTable, ROADS } from '../../tools/gear-lab/friction.mjs';
import { outline, slice, onRoad, across, footprint, gather, shapeOf } from '../../tools/gear-lab/wheel3d.mjs';
import { solvedOf } from '../../tools/gear-lab/wheel3d_store.mjs';
import { solid, floor } from '../../tools/gear-lab/solid.mjs';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`), D = Math.PI / 180, COARSE = { lip: 2, most: 7, along: 1.6, fineTo: 6.4, reach: 0.6, nr: 3 };

test('wheel in 3D: every reference wheel makes a sound slice', () => {
  for (const [k, spec] of Object.entries(WHEELS)) {
    const w = wheelOf(spec), t = outline(w), m = slice(w, COARSE);
    near(t[0].y, -t.at(-1).y, 1e-9, `${k}: the outline is the same on both sides`); assert.ok(t.at(-1).y <= w.width * 500 + 1e-9 && t.at(-1).y >= w.patch * 500 - 1e-9, `${k}: as wide as patch and lips, no wider than the wheel`);
    for (let j = 1; j < t.length; j++) assert.ok(t[j].y > t[j - 1].y, `${k}: the outline runs one way`);
    assert.doesNotThrow(() => solid(m, { parts: [{ surface: floor(1e7), seat: false }] }), `${k}: no block is inside out`);
    assert.equal(m.bond.reduce((n, v) => n + v, 0), (m.ny + 1) * (m.nk + 1), `${k}: the layer on the core is bonded, nothing else`);
  }
  assert.throws(() => slice(wheelOf({ coreW: 0.08 })), /core does not fit/);
});

test('wheel in 3D: a small solve carries load, mirrors, and leans on the lip that leads', () => {
  const w = wheelOf({ dia: 0.07, patch: 0.04, width: 0.044, lipR: 0.003, coreW: 0.03, coreDia: 0.04, set: 0 }), mesh = slice(w, COARSE), road = onRoad(w, { mesh, mu: 1 });
  const s = road.to(0.5), rows = across(mesh, road.spots()), sum = rows.reduce((n, r) => n + r.line * r.dy, 0);
  assert.ok(s.Fz > 5 && s.Fz < 40, `load in E mm2: ${s.Fz}`); near(sum, s.Fz, 1e-6 * s.Fz, 'the rows add up to the load'); near(s.Fy, 0, 1e-6 * s.Fz, 'a core in the middle pushes neither way'); near(s.core.Fz, s.Fz, 1e-3 * s.Fz, 'the core carries what the road gives');
  rows.forEach((r, j) => near(r.line, rows[rows.length - 1 - j].line, 1e-6, 'same on both sides'));
  const mid = rows[rows.length >> 1], a = Math.sqrt(4 * mid.line * 35 * 0.75 / Math.PI); near(mid.a, a, 0.25 * a, 'contact length near a line contact\'s, on this coarse mesh');
  const t = road.to(0.5, -0.6), pushed = across(mesh, road.spots()), cy = (rs) => rs.reduce((n, r) => n + r.line * r.dy * r.y, 0) / rs.reduce((n, r) => n + r.line * r.dy, 0);
  assert.ok(t.Fy > 0.2 * t.Fz && t.Fy < t.Fz, `pushed away from the board, the road pushes the running surface toward it: ${t.Fy / t.Fz}`); assert.ok(cy(pushed) < -1, `and the load moves to the outboard lip: ${cy(pushed)} mm`);
});

test('wheel in 3D: a table is read between its states, and a load outside it is scaled', () => {
  const shape = shapeOf(wheelOf({ set: 0 })), opt = COARSE, n = outline(wheelOf({ set: 0 }), opt).length - 1, st = (shove, Fz, q, tiltTo) => ({ shove, Fz, Fy: q * Fz, slid: 0, line: Array.from({ length: n }, (_, j) => (Fz / 50) * (1 + tiltTo * (j / (n - 1) - 0.5))), a: Array(n).fill(Math.sqrt(Fz)) });
  const t = gather(shape, [{ out: [st(0, 10, 0, 0), st(-1, 12, 0.6, -1)] }, { out: [st(0, 30, 0, 0), st(-1, 36, 0.6, -1)] }], opt, { sink: [0.3, 0.9], mu: 1.5 });
  assert.equal(t.sinks[0].states.length, 3, 'a core in the middle: the other way is the mirror image');
  const f = footprint(t, 20, 0); near(f.sink, 0.6, 1e-9, 'half way between the two sinks'); near(f.line[0], 0.4, 1e-9, 'and between their loads');
  const g = footprint(t, 24, 0.6), h = footprint(t, 24, -0.6); near(g.sink, 0.6, 1e-9, 'with side force the solved loads are higher'); assert.ok(g.line[0] > g.line.at(-1)); near(g.line[0], h.line.at(-1), 1e-9, 'mirror image');
  near(footprint(t, 24, 5).line[0], g.line[0], 1e-9, 'past the largest side force it stays'); near(footprint(t, 5, 0).a[0], Math.sqrt(10) * Math.sqrt(0.5), 1e-9, 'a small load: length with the root of the load'); near(footprint(t, 60, 0).line[0], 2 * 30 / 50, 1e-9, 'a large one: line load with the load');
  /* the sink follows the power law between the solved sinks, and `rate` is that curve's slope */
  const p = gather(shape, [{ out: [st(0, 10, 0, 0), st(-1, 12, 0.6, -1)] }, { out: [st(0, 10 * 2 ** 1.3, 0, 0), st(-1, 12 * 2 ** 1.3, 0.6, -1)] }], opt, { sink: [0.4, 0.8], mu: 1.5 }), mid = footprint(p, 16, 0), step = (footprint(p, 16.16, 0).sink - footprint(p, 15.84, 0).sink) / 0.32;
  near(mid.sink, 0.4 * 1.6 ** (1 / 1.3), 1e-9, 'sink by the power law'); near(mid.rate, 1 / step, 1e-3 * mid.rate, 'rate is the slope'); near(mid.rate, 1.3 * 16 / mid.sink, 1e-9, 'and the power times load over sink');
  for (const F of [4, 40]) near(footprint(p, F, 0).rate, 1.3 * F / footprint(p, F, 0).sink, 1e-9, 'outside the solved loads the same power');
  /* a sink whose push failed has one state: it is read as it is, at any side force */
  const one = gather(shape, [{ out: [st(0, 10, 0, 0)] }, { out: [st(0, 30, 0, 0), st(-1, 36, 0.6, -1)] }], opt, { sink: [0.3, 0.9], mu: 1.5 });
  for (const q of [-0.6, 0, 0.6]) for (const F of [5, 10, 20, 50]) { const r = footprint(one, F, q); assert.ok(r.sink > 0 && r.rate > 0 && r.line.every(Number.isFinite) && r.a.every(Number.isFinite), `one state, load ${F}, side ${q}`); }
  const alone = footprint({ ...one, sinks: one.sinks.slice(0, 1) }, 20, 0.3); near(alone.line[0], 2 * 10 / 50, 1e-9, 'one sink with one state: scaled'); near(alone.rate, (4 / 3) * 20 / alone.sink, 1e-9, 'with the power 4/3');
});

test('wheel in 3D: the stored tables give the wheel model a footprint that carries its load', () => {
  for (const k of ['usual', 'usualRound', 'usualSquare', 'snakes75', 'essert72', 'reimer72', 'reimer72pro']) {
    const spec = WHEELS[k], w = wheelOf(spec), m = urethane(spec), st = strips(w, m), t = solvedOf(w); assert.ok(t, `${k}: solved (node tools/gear-lab/wheel3d_lab.mjs solve)`); const bed = press(w, st, 233); st.solved = t;
    for (const [F, Fy] of [[233, 0], [233, 180], [233, -180], [90, 0], [600, 300]]) { const c = press(w, st, F, Fy); let sum = 0; c.p.forEach((row, j) => { for (const p of row) sum += p * 2 * c.a[j] / row.length * st.dy; }); near(sum, F, 1e-6 * F, `${k}: pressure adds up to ${F} N`); assert.ok(c.long > 0.004 && c.long < 0.02 && c.peak < 6e6, `${k}: a patch of a wheel's size`); }
    near(press(w, st, 233).long, bed.long, 0.3 * bed.long, `${k}: about as long as the strips' own springs make it`);
    assert.ok(press(w, st, 233, 180).centre < press(w, st, 233, 0).centre - 0.001, `${k}: the road pushing the running surface toward the board moves the load outboard`);
    assert.ok(press(w, st, 233, -180).centre > press(w, st, 233, 0).centre + 0.001, `${k}: and the other way inboard`);
  }
  const spec = WHEELS.usual, w = wheelOf(spec), m = urethane(spec), st = strips(w, m), mu = frictionTable(m, ROADS.asphalt); st.solved = solvedOf(w);
  const at = (a) => sideForce(w, st, mu, 233, a * D, 10).muY; assert.ok(at(1) > 0.08 && at(1) < 0.25 && at(15) > 0.8 && at(15) < 1.4 && at(60) < at(15), 'a wheel\'s curve');
});

test('wheel in 3D: round lips carry more of the load on their rounding than square ones, and skin acts on what it covers', () => {
  const ride = (spec, a = 16) => { const w = wheelOf(spec), m = urethane(spec), st = strips(w, m); st.solved = solvedOf(w); assert.ok(st.solved, 'solved'); return { st, q: sideForce(w, st, frictionTable(m, ROADS.asphalt), 233, a * D, 10) }; };
  const sq = ride(WHEELS.usualSquare), rd = ride(WHEELS.usualRound); assert.ok(rd.q.patch.lips > sq.q.patch.lips + 0.02 && rd.q.patch.lips < 0.25, `share on the rounding at the limit: round ${rd.q.patch.lips}, square ${sq.q.patch.lips}`);
  near(rd.q.muY, sq.q.muY, 0.03 * sq.q.muY, 'the lip\'s radius by itself hardly moves the limit: if this fails the finding in README has changed');
  const lips = ride({ ...WHEELS.usualRound, skin: 'lips' }), all = ride({ ...WHEELS.usualRound, skin: 'all' });
  assert.equal(rd.st.filter((s) => s.grip > 1).length, 0); assert.ok(lips.st.some((s) => s.grip === SKIN && s.lip) && lips.st.every((s) => s.lip || s.grip === 1)); assert.ok(all.st.every((s) => s.grip === SKIN));
  assert.ok(lips.q.muY >= rd.q.muY && lips.q.muY < 1.02 * rd.q.muY, 'skin on the lips: a little more'); assert.ok(all.q.muY > 1.03 * rd.q.muY && all.q.muY < SKIN * 1.03 * rd.q.muY, `skin all over: about as much more as skin holds: ${all.q.muY / rd.q.muY}`);
});
