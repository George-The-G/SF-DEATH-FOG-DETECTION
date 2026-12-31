/** Gear decides when an own board wobbles (CALM in skater/board_sim.js), but never at everyday speeds within what people use. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mount } from '../../site/v3/game/open/rides.js';
import { settings, baseOf } from '../../site/v3/game/open/settings.js';

const at = (key, v, way) => settings().find((s) => s.key === key).ways.find((w) => !way || w.way === way).at.find((q) => q.v === v);
/** A nudge at `mph`, hands off, the speed held: the turning left of it after 2.5 s over what it was at first. `thr`: how low he stands. */
function left(setup, mph, thr) {
  const run = (nudge) => { const b = mount(setup, 0, mph / 2.23694), bs = b.sim.s, turn = [], step = () => b.step({ steer: 0, thr, btn: 0 }, {}, () => {}); for (let k = 0; k < 40; k++) step(); if (nudge) { bs.phiFV += 0.6; bs.phiRV += 0.6; bs.r += 0.15; } const v = bs.speed; for (let k = 0; k < 170; k++) { step(); const q = v / bs.speed; bs.vx *= q; bs.vz *= q; turn.push(bs.r); } return turn; };
  const a = run(true), b = run(false), d = a.map((v, k) => Math.abs(v - b[k])); return Math.max(...d.slice(140)) / Math.max(...d.slice(0, 20));
}

test('up to 36 mph no usual setup wobbles by itself, standing or low', () => {
  const heavy = at('truck.angle', 8).setup(baseOf('double')); heavy.lb = 260; const all = [heavy, at('truck.angle', 8, 'rear').setup(baseOf('double')), at('truck.angle', 8).setup(baseOf('double')), at('wheels.lipR', 1).setup(baseOf('double')), at('weight', 260).setup(baseOf('double'))];
  for (const s of all) for (const mph of [20, 24, 28, 32, 36]) for (const thr of [0, 64]) { const n = left(s, mph, thr); assert.ok(n < 1, `${mph} mph, ${thr}: ${n}`); }
});
test('faster than that the gear decides: steep trucks wobble at 60 mph, flat ones do not', () => {
  assert.ok(left(at('truck.angle', 8).setup(baseOf('double')), 60, 0) > 1); assert.ok(left(at('truck.angle', -8).setup(baseOf('double')), 60, 0) < 0.5);
});
