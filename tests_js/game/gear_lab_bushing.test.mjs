/** The bushing half of the gear test bench (tools/gear-lab): the 3D rubber solver against answers known by hand, and a truck's stack of two bushings. Rankings by makers and riders: `node tools/gear-lab/bushing_lab.mjs check`. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ring, solid, floor } from '../../tools/gear-lab/solid.mjs';
import { stackOf, leanCurve, settle } from '../../tools/gear-lab/bushing.mjs';
import { assemble, placed, GRID } from '../../tools/gear-lab/bushing_solve.mjs';
import { get, quick, has } from '../../tools/gear-lab/store.mjs';
import { PLACED } from '../../tools/gear-lab/bushing_plan.mjs';
import { KNOWN, USUAL } from '../../tools/gear-lab/bushing_reference.mjs';

const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`), D = Math.PI / 180;
const seated = (o) => { const a = assemble(placed(o, o)); return solid(a.mesh, { parts: a.parts, tight: a.tight, mooney: 0.6 }); };

test('rubber: squeezed between slippery plates and stuck to them, it answers as the textbooks say', () => {
  for (const k of KNOWN) { const { got, want } = k.run(); near(got / want, 1, 0.15, k.says); }
});

test('rubber: it keeps its volume, and what goes into one side comes out of the other', () => {
  const s = solid(ring({ H: 15, outer: () => 12.7, inner: 4.95 }), { parts: [{ surface: floor(14), seat: false }, { surface: floor(16), seat: true }] }), g = s.go({ squeeze: 2, shift: 0.5, tilt: 6 * D });
  near(g.parts[0].Fz, -g.parts[1].Fz, 0.02 * g.Fz, 'up and down'); near(g.parts[0].Fy, -g.parts[1].Fy, 0.02 * g.Fz, 'sideways'); assert.ok(g.M < 0, 'it rights the hanger');
  const at = (n, e) => s.x[3 * n + e], first = s.mesh.X; let grown = 0; for (let i = 0; i < s.mesh.n; i++) if (Math.abs(first[3 * i + 2] - 7.5) < 0.1) grown += Math.hypot(at(i, 0), at(i, 1)) - Math.hypot(first[3 * i], first[3 * i + 1]); assert.ok(grown > 0, 'squeezed, it bulges');
});

test('washers: a cup acts once the rubber bulges into it, and a bushing too wide for it sits on the rim', () => {
  const squeeze = (o, e) => seated(o).go({ squeeze: e, shift: 0, tilt: 0 }).Fz, flat = {}, cup = { washer: 'large_cup' };
  near(squeeze(cup, 1) / squeeze(flat, 1), 1, 0.02, 'a light squeeze does not know the cup'); assert.ok(squeeze(cup, 4) > 1.2 * squeeze(flat, 4), 'a hard one does');
  assert.equal(assemble(placed({ washer: 'cup' })).perched, 4); assert.equal(assemble(placed({ washer: 'cup', shape: 'cone' })).perched, 0);
});

test('stack: it rights a lean, the nut firms it up, load settles it toward the deck, and the fast form is the solved one where that was solved', () => {
  for (const k in PLACED) assert.ok(has(PLACED[k]), `${k} is solved and kept: node tools/gear-lab/bushing_lab.mjs solve`);
  const s = stackOf(USUAL, quick), loose = stackOf({ ...USUAL, nut: 0 }, quick), hard = stackOf({ ...USUAL, bs: { ...USUAL.bs, duro: 93 } }, quick), M = (q, d) => leanCurve(q, 450, [d])[0].M;
  assert.ok(M(s, 5) > 1 && M(s, 5) < 30, `${M(s, 5)} Nm`); assert.ok(M(s, 15) > M(s, 5) && M(hard, 5) > M(s, 5) && M(s, 2) > M(loose, 2)); assert.ok(settle(s, 1000) < settle(s, 200));
  const a = s.wrench({ y: 0.0005, z: -0.001, tilt: 0.1 }), b = s.wrench({ y: -0.0005, z: -0.001, tilt: -0.1 }); near(a.Mx, -b.Mx, 1e-6, 'the same to both sides'); near(a.Fz, b.Fz, 1e-6, 'and as high');
  const f = s.force([0, 0, -0.001, 0, 0.1, 0]), g = s.force([0, 0, -0.001, 0.1, 0, 0]); near(f[4], g[3], 1e-9, 'round: pitch is as stiff as lean'); near(f[3], 0, 1e-9, 'and does not lean it');
  const was = get(PLACED.base).out.M.data, now = quick(PLACED.base).out.M.data; near(Math.max(...was.map((v, i) => Math.abs(v - now[i]))), 0, 0.5, 'fast form on the usual bushing'); assert.equal(was.length, GRID.squeeze.length * GRID.shift.length * GRID.tilt.length);
  assert.ok(s.dynamic(5).tan > 0 && s.dynamic(5).tan < s.dynamic(500).tan && s.dynamic(5, 0).k > s.dynamic(5, 40).k);
});
