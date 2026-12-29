// Gear bench: the whole board in time (tools/gear-lab/board_time.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import { boardOf, turn, GRID } from '../../tools/gear-lab/board.mjs';
import { truckTables, rider, wheelsOver, ride, answer, slide, BODY_SPIN } from '../../tools/gear-lab/board_time.mjs';
import { sweep } from '../../tools/gear-lab/truck.mjs';
import { freshBuild } from '../../site/v3/game/skater/workshop.js';

const D = Math.PI / 180, G = 9.81, near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const grid = { angles: [...GRID.angles.filter((_, i) => i % 2 === 0), 75 * D, 90 * D], loads: GRID.loads.filter((_, i) => i % 2 === 0 || i === GRID.loads.length - 1) }; // a coarse wheel grid: quick
const b = boardOf(freshBuild('none'), { grid }), who = rider(b), trucks = truckTables(b), wheel = wheelsOver(b, [2, 4, 7, 8, 10]), with_ = { trucks, wheel };

test('the trucks\' grid reads as the truck, and to the left as the mirror image', () => {
  b.ends.forEach((e, i) => { const s = sweep(e.t, { load: e.N, side: 130, leans: [3.5 * D], bushings: e.bush })[0], g = trucks[i](3.5 * D, 130); near(g.steer, s.steer, 0.03 * D, 'steer'); near(g.roll, s.roll, 0.3, 'roll'); const m = trucks[i](-3.5 * D, -130); near(m.steer, -g.steer, 1e-12, 'mirror steer'); near(m.hold, -g.hold, 1e-12, 'mirror hold'); });
});

test('what moves: the whole weight, over the point the wheels\' loads say, turning with the board and feet alone', () => {
  near(who.kg, b.kg, 1e-9, 'kg'); near(who.a + who.c, b.base, 1e-9, 'wheelbase'); near(who.c / b.base, b.front, 1e-9, 'share on the front'); assert.ok(who.spin > who.boardSpin && who.spin < 1.5, `${who.spin} kg m2`);
  assert.ok(rider(b, { bodySpin: 1.3 }).spin > who.spin + 1.29);
});

test('held at a lean it settles on the steady model\'s turn, and spins where that has none', () => {
  for (const lean of [1, 2]) { const a = answer(b, who, { V: 8, lean: lean * D, ...with_ }), t = turn(b, { lean: lean * D, V: 8 }); assert.ok(t.holds && a.g != null); near(a.g / t.g, 1, 0.015, `${lean} degrees`); assert.ok(a.rise > 0.05 && a.rise < 1); assert.ok(a.over < 1.2); }
  const t = turn(b, { lean: 3 * D, V: 8 }), a = answer(b, who, { V: 8, lean: 3 * D, ...with_ }); assert.ok(t.spins, 'no steady turn at 3 degrees'); assert.ok(a.spins && a.g == null, 'and in time it goes sideways');
});

test('a slide: what the wheels take out is what the board loses, at any step', () => {
  const run = (o) => slide(b, who, { ...with_, ...o }), s = run({}), e = s.rows.at(-1), lost = s.rows[0].moving - e.moving; near(lost / (e.taken - e.given), 1, 0.01, 'energy');
  assert.ok(s.reached > 55 * D && s.reached < 65 * D, 'it got out to about 60 degrees'); assert.ok(s.breaks > 30 && s.breaks < 120); assert.ok(s.holds < s.breaks / 4, 'holding a slide takes far less twist than starting it'); assert.ok(s.lost > 2 && s.back != null && s.back < 1);
  const h = run({ dt: 5e-4 }), q = run({ settle: 15e-3 }); for (const k of ['breaks', 'lost', 'hooks']) { near(h[k] / s[k], 1, 0.01, `half the step, ${k}`); near(q[k] / s[k], 1, 0.01, `three times the settling, ${k}`); }
  const mid = s.rows.find((r) => r.t >= 1), all = (mid.used[0] * (mid.loads[0][0] + mid.loads[0][1]) + mid.used[1] * (mid.loads[1][0] + mid.loads[1][1])) / (who.kg * G); near(Math.hypot(mid.across, mid.along), all, 0.03, 'sliding, the board is slowed and pushed aside by its wheels\' side force alone');
  // what he twists the board with turns his own body the other way: its turning is the twist summed twice, and it is far more than any rider turns
  let rate = 0, turned = 0; for (let i = 1; i < s.rows.length; i++) { const dt = s.rows[i].t - s.rows[i - 1].t; rate -= (s.rows[i - 1].twist + s.rows[i].twist) / 2 / BODY_SPIN * dt; turned += rate * dt; } near(e.body / turned, 1, 0.03, 'his body, turned by the twist');
  assert.ok(s.turned[0] > 45 * D && s.turned[1] > s.turned[0], `turned back ${s.turned[0] / D} degrees when the board is out`); near(run({ top: -60 * D }).turned[0], s.turned[0], 1e-6, 'and the same to the left');
  const l = run({ top: -60 * D }); near(l.breaks, s.breaks, 1e-6, 'a slide to the left is the mirror image'); near(l.hooks, s.hooks, 1e-9, 'hooks'); near(l.rows.at(-1).y, -s.rows.at(-1).y, 1e-6, 'path');
});

test('rolling straight nothing turns, and the wheels\' rolling loss alone slows it', () => {
  const rows = ride(b, who, () => ({}), { V: 8, secs: 1, ...with_ }), e = rows.at(-1); near(e.y, 0, 1e-9, 'straight'); near(e.turn, 0, 1e-12, 'no turning'); assert.ok(e.V < 8 && e.V > 7.8, `${e.V} m/s after a second`);
});
