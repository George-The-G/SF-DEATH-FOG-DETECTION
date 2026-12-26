/** Two sticks with the new skater: the right one through createThumb, both through createSticks, and what he then does on the board. Strokes are never the same size, speed or place. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { newRight } from '../../site/v3/game/ui/hand.js';
import { createSticks } from '../../site/v3/game/ui/input.js';
import { pushFor, PUSH } from '../../site/v3/game/ui/flick_ui.js';
import { createRider, MOVE } from '../../site/v3/game/skater/rider.js';
import { TRICKS, T } from '../../site/v3/game/sim/tricks.js';
import { createCourse } from '../../spikes/active_rider/course.js';

const TICK = 1000 / 60, IDLE = { steer: 0, thr: 0, btn: 0 }, road = () => createCourse({ bumps: [], halfW: 1e6, grade: 0.08 });
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, R = (a, b) => a + (b - a) * rnd(), side = () => (rnd() < 0.5 ? 1 : -1);
/** legs: [dx, dy, ms] of the right thumb from where it comes down, dy down. left: the left stick, or what it is at t ms. hand: [down at, up at, dx, dy] of the Grab button. */
function ride(legs, { left = IDLE, lift = true, speed = R(11, 15), stance = 1, hand = null, after = 1500 } = {}) {
  const th = newRight(), mix = createSticks(), r = createRider(road()), ev = [], said = [], X = R(230, 340), Y = R(560, 740), out = { said, btn: 0, slid: 0, low: 0, popped: false, spun: 0, grabs: new Set(), turned: 0 };
  r.opt.stance = th.stance = stance; r.place(0, 0, 0, speed); let t = 300, x = X, y = Y; ev.push([t, 'down', 1, x, y]);
  for (const [dx, dy, ms] of legs) { const n = Math.max(1, Math.round(ms / 8)), still = x === X + dx && y === Y + dy ? 0 : 1, x0 = x, y0 = y; for (let i = 1; i <= n; i++) { t += ms / n; ev.push([t, 'move', 1, x0 + ((X + dx - x0) * i) / n + still * R(-1, 1), y0 + ((Y + dy - y0) * i) / n + still * R(-1, 1)]); } x = X + dx; y = Y + dy; }
  if (lift) ev.push([t + 4, 'up', 1]); if (hand) ev.push([hand[0], 'down', 2, 60, 600, true], [hand[0] + 60, 'move', 2, 60 + hand[2], 600 + hand[3]], [hand[1], 'up', 2]); ev.sort((a, b) => a[0] - b[0]); let k = 0;
  for (let T = 0; T < t + after; T += TICK) {
    while (k < ev.length && ev[k][0] <= T) { const [a, what, id, px, py, h] = ev[k++]; if (what === 'up') th.up(id, a); else th[what](id, px, py, a, h); }
    const s = r.s, m = r.m, air = m.move === MOVE.POP || m.move === MOVE.AIR; th.feel(m.move === MOVE.AIR, s.on); const i = mix(typeof left === 'function' ? left(T) : left, th.read(T), { inAir: air });
    r.step(i, (e) => said.push(e.name)); out.btn |= i.btn; if (s.on) { out.slid++; if (out.slid === 30) out.low = s.low; out.turned = Math.max(out.turned, Math.abs(s.turned)); out.dir = Math.sign(s.slide); } if (air) out.popped = true; if (m.grab) out.grabs.add(m.grab); out.move = m.move;
  }
  return out;
}
const arc = (d, up, turn, ms) => { const rx = R(68, 95), ry = R(45, 75), P = Array.from({ length: 50 }, (_, i) => { const a = ((90 - (turn * (i + 1)) / 50) * Math.PI) / 180; return [d * rx * Math.cos(a), up * ry * (1 - Math.sin(a)), ms / 50]; }); return P; };
const all = (n, f) => { let ok = 0; for (let i = 0; i < n; i++) ok += f(i) ? 1 : 0; return ok / n; };

test('a flick to a side slides and lets go again when it is eased home, whatever the left stick leans', () => {
  assert.ok(all(40, () => { const d = side(), o = ride([[d * R(80, 100), R(-8, 8), R(70, 120)], [d * 85, 0, R(200, 500)], [0, 0, 250]], { left: { steer: Math.round(R(-60, 60)), thr: 0, btn: 0 } }); return o.slid > 12 && !o.popped && o.move === MOVE.RIDE && o.turned < 1; }) > 0.9);
});
test('the left stick says how low he slides', () => {
  const go = (thr) => ride([[88, 0, 90], [88, 0, 500], [0, 0, 250]], { speed: 13, left: { steer: 0, thr, btn: 0 } }).low; assert.ok(go(100) > go(0) + 0.2 && go(0) > go(-127) + 0.2, `${go(100)} ${go(0)} ${go(-127)}`);
});
test('a U on the right stick is a 180, a full circle a 360, drawn up or down', () => {
  const u = all(40, (i) => { const d = side(), up = i % 2 ? -1 : 1, x = d * R(82, 96); return ride([[x, 0, R(80, 120)], [x, up * R(75, 110), R(140, 300)]]).turned === 1; }); assert.ok(u > 0.9, `180 ${u}`);
  const o = all(40, (i) => ride(arc(side(), i % 2 ? -1 : 1, 380, R(480, 800)), { speed: R(12, 16) }).turned === 2); assert.ok(o > 0.85, `360 ${o}`);
});
test('a flick up is an ollie, also out of a carve, and to a side a flip; the left stick spoils neither', () => {
  for (const steer of [0, 50, -50]) { const o = ride([[0, 40, 200], [R(-6, 6), -60, 90]], { left: { steer, thr: 0, btn: 0 }, lift: true }); assert.ok(o.said.includes('Ollie'), `${steer}: ${o.said}`); }
  for (const steer of [0, 50, -50]) { const o = ride([[0, 40, 200], [55, -55, 110]], { left: { steer, thr: 100, btn: 0 } }); assert.ok(o.said.some((n) => n.startsWith(TRICKS[T.KICKFLIP].name)), `${steer}: ${o.said}`); }
  for (const steer of [80, 100, 120]) { const o = ride([[0, 40, 200], [0, -60, 90]], { left: (t) => ({ steer: t > 450 ? steer : 0, thr: 0, btn: 0 }) }); assert.deepEqual(o.said.slice(0, 1), ['Ollie 180'], 'a hard lean turns him'); }
});
test('the Grab button in a slide is a hand on the board, moved it is another grab, and by itself it does nothing', () => {
  const legs = [[88, 0, 90], [88, 0, 1100], [0, 0, 250]], got = (dx, dy, from = 600) => [...ride(legs, { speed: 14, hand: [from, 1400, dx, dy] }).grabs];
  assert.deepEqual(got(0, 0), [T.MELON]); assert.ok(got(0, -50).includes(T.NOSE)); assert.ok(got(0, 50).includes(T.TAIL)); assert.deepEqual(got(0, 0, 100), [T.MELON], 'held since before the slide');
  const o = ride([[2, 2, 900]], { hand: [350, 900, 0, -90] }); assert.equal(o.btn, 0); assert.equal(o.popped, false);
});
test('a tap on Push is a small push, holding it a bigger one, holding on another', () => {
  assert.equal(pushFor(0), PUSH.soft); assert.equal(pushFor(PUSH.grow), PUSH.hard); assert.equal(pushFor(PUSH.on + 1), 0); assert.equal(pushFor(PUSH.beat), PUSH.soft);
  const mix = createSticks(); assert.deepEqual(mix({ steer: 40, thr: 100, btn: 0 }, { steer: 0, thr: 30, btn: 16 }), { steer: 40, thr: 30, btn: 16 }, 'steering goes on, and the push is as hard as asked');
  const to = (ms) => { const r = createRider(createCourse({ bumps: [], halfW: 1e6, grade: 0 })); r.place(0, 0, 0, 2); for (let t = 0; t < 1200; t += TICK) r.step({ steer: 0, thr: t < ms ? pushFor(t) : 0, btn: t < ms && pushFor(t) ? 16 : 0 }); return r.s.speed; }; assert.ok(to(400) > to(50) + 0.4, `${to(400)} ${to(50)}`);
});
test('on foot the right stick is out of it', () => { assert.deepEqual(createSticks()({ steer: 9, thr: 9, btn: 0 }, { steer: 127, thr: 0, btn: 4 }, { afoot: true }), { steer: 9, thr: 9, btn: 0 }); });
