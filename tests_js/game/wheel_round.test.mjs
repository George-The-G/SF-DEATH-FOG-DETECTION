/* Wheels that are no longer round (site/v3/game/skater/wheel_round.js): what their flats do at each speed, and to the ride. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../../site/v3/game/skater/workshop.js';
import { mountBoard } from '../../site/v3/game/skater/hardware.js';
import { dentAt, thumpAt, thumps, missing, SPEEDS } from '../../site/v3/game/skater/wheel_round.js';
import { BTN } from '../../site/v3/game/core/const.js';
import { mount } from '../../site/v3/game/open/rides.js';

const hw = mountBoard(W.specOf(W.freshBuild('single'), 200)), read = thumps(hw.wheel, hw.refWheelLoad), at = (flats, v) => ({ ...read(flats, v, {}) }), one = (f) => [[f, 0]];
const made = (worn) => { const b = W.freshBuild('single'); b.worn.forEach((q, i) => Object.assign(q, typeof worn === 'function' ? worn(i) : worn)); return b; };

test('a round wheel does nothing; a flat stands back in its middle and not beside it; two make two dents', () => {
  for (const v of [0, 1, 8, 30]) assert.deepEqual(at([], v), { load: 0, off: 0, drag: 0, jumps: 0, holds: 1, follow: 1 });
  const R = 0.036, two = [[0.001, 0], [0.002, 2]]; assert.equal(dentAt(R, two, 0), 0.001); assert.equal(dentAt(R, two, 2), 0.002); assert.equal(dentAt(R, two, 1), 0); assert.equal(dentAt(R, two, 2 - 2 * Math.PI), 0.002);
});

test('slowly the axle follows the flat, on the road all the time; at riding speed the wheel leaves the road, holds less and rolls harder', () => {
  const slow = at(one(0.001), 1), ride = at(one(0.001), 7); assert.ok(slow.load < 0.1 && slow.off === 0 && slow.holds > 0.97); assert.ok(ride.load > 5 * slow.load && ride.off > 0 && ride.holds < 0.92 && ride.drag > 0.001);
  const stands = at(one(0.002), 0); assert.ok(stands.load === 0 && stands.drag === 0 && stands.holds === 1);
  for (const v of SPEEDS) { const r = thumpAt(hw.wheel, one(0.003), hw.refWheelLoad, v); for (const k in r) assert.ok(Number.isFinite(r[k]), k); assert.ok(r.holds > 0.2 && r.holds <= 1 && r.off < 0.9 && r.drag < 0.1); }
  const mean = (f) => SPEEDS.reduce((n, v) => n + 1 - at(f, v).holds, 0); assert.ok(mean(one(0.002)) > mean(one(0.001)) + 0.2, 'a deeper one more'); assert.ok(mean([[0.001, 0], [0.001, 2], [0.001, 4]]) > mean(one(0.001)) + 0.2, 'three more than one');
  assert.ok(missing(0) === 0 && missing(1) === 1 && missing(3) === 0);
});

test('the same numbers whoever asks first: a ride picked up half way is the same ride', () => { const f = [[0.00131, 0.4], [0.0008, 2.2]], a = at(f, 9), b = at(f.map(([d, p]) => [d, p + 1]), 9); assert.deepEqual(a, b, 'and where the wheel stands does not matter'); });

test('he feels his flats only while he rolls: not standing after a Reset, nor on foot or in a fall', () => {
  const go = (what) => { const b = mount({ build: made({ flat: 1.5 }), lb: 200 }, 0, 6), step = (btn = 0) => b.step({ steer: 0, thr: 0, btn }, {}, () => {}); for (let k = 0; k < 60; k++) step(); assert.ok(b.s.flats > 0.1, `${b.s.flats}`); what(b, step); for (let k = 0; k < 30; k++) step(); return b.s; };
  const reset = go((b, step) => step(BTN.RESPAWN)); assert.ok(reset.speed < 0.1 && reset.flats === 0, `${reset.speed} ${reset.flats}`); const down = go((b) => b.fall(1)); assert.ok(Number.isFinite(down.speed)); assert.equal(down.flats, 0);
});

test('in the ride: unlike wheels shake the board, all of them slow it, and it lets go sooner in a hard turn', () => {
  const go = (worn, v, steer, n) => { const o = mount({ build: made(worn), lb: 200 }, 0, v), s = o.sim.s; let shake = 0, limit = 0; for (let k = 0; k < n; k++) { const was = s.phiF; o.step({ steer, thr: 0, btn: 0 }, {}, () => {}); if (k > 60) { shake = Math.max(shake, Math.abs(s.phiF - was) * 60); limit = Math.max(limit, s.uFL, s.uFR, s.uRL, s.uRR); } } return { shake, limit, v: s.speed, felt: o.s.flats }; };
  const round = go({}, 7, 0, 240), odd = go((i) => (i ? {} : { flat: 2 }), 7, 0, 240), all = go({ flat: 1, flat2: 1, at2: 120, flat3: 1, at3: -110 }, 7, 0, 240); assert.ok(round.shake < 2e-3 && round.felt === 0); assert.ok(odd.shake > 0.03, `${odd.shake}`); assert.ok(all.v < round.v - 0.2); assert.ok(all.felt > 0.1);
  assert.ok(go({ flat: 1 }, 11, 85, 180).limit > 1.15 * go({}, 11, 85, 180).limit);
});
