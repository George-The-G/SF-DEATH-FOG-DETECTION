/** The body posed by rules (spikes/active_rider/pose.js): the weight must sit where the feet can hold it. A lean the wrong way for the turn fails here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSlider } from '../../spikes/active_rider/slide.js';
import { createCourse } from '../../spikes/active_rider/course.js';
import { createPose } from '../../spikes/active_rider/pose.js';
import { DECK, J } from '../../site/v3/game/render/rig.js';
import { strain } from '../../site/v3/game/render/human.js';

const course = createCourse({ bumps: [], halfW: 400, grade: 0.08 }), DT = 1 / 60, at = (m, i) => [m.j[i * 3], m.j[i * 3 + 1], m.j[i * 3 + 2]];
function ride({ stance = 1, fakie = false, v = 9, ticks, f }, look) {
  const s = createSlider(course), pose = createPose(), m = { j: new Float32Array(51) }, p = {}; s.place(0, 0, 0, v); if (fakie) { s.s.psi = Math.PI; s.s.fakie = true; }
  for (let t = 0; t < ticks; t++) { const h = s.s.h; s.step(f(t), null); s.show(p); p.stance = stance; pose(m, p, DT, p.slide); look(t, { m, p, pose, turn: Math.sign(s.s.h - h) }); }
}
const cases = []; for (const stance of [1, -1]) for (const fakie of [false, true]) for (const dir of [-1, 1]) cases.push({ stance, fakie, dir });

test('left turn, left lean; right turn, right lean: every stance, riding switch, any height', () => {
  for (const c of cases) for (const thr of [0, 45, 100]) ride({ ...c, ticks: 110, f: (t) => ({ steer: t < 20 ? 0 : c.dir * 75, thr, btn: 0 }) }, (t, { m, p, pose, turn }) => {
    const say = `${JSON.stringify(c)} thr ${thr} tick ${t}`, right = p.fakie ? -1 : 1, off = pose.facts; // joints are in the frame of the nose, which points back in switch
    if (t > 45) assert.equal(turn, c.dir, say);
    if (t > 38) assert.ok(c.dir * right * -c.stance * off.com[2] > 0, `${say}: weight out of the turn`); // a crouched rider's hips sit behind the heels, so it is the weight that counts
    if (t > 60) { assert.ok(c.dir * p.lean > 0.3, say); assert.ok(c.dir * right * (at(m, J.CHEST)[2] - at(m, J.HIPS)[2]) > 0, `${say}: torso out of the turn`); assert.ok(Math.abs(off.com[2] - Math.tan(off.tilt) * (off.com[1] - DECK)) < 0.12, `${say}: a weight the feet cannot hold`); }
  });
});

test('a stand-up slide on either edge: balanced once it has settled, no joint past its limit, nothing jumps', () => {
  const ramp = (t, a, n, x, y) => x + (y - x) * Math.min(1, Math.max(0, (t - a) / n));
  for (const stance of [1, -1]) for (const dir of [1, -1]) {
    let was = null; const f = (t) => ({ steer: Math.round(dir * (t < 145 ? ramp(t, 45, 14, 0, 118) : ramp(t, 145, 16, 118, 0))), thr: Math.round(t < 40 ? ramp(t, 8, 14, 0, 85) : ramp(t, 40, 14, 85, -28)), btn: t >= 50 && t < 158 ? 4 : 0 });
    ride({ stance, v: 13.4, ticks: 230, f }, (t, { m, p, pose }) => {
      const say = `stance ${stance} dir ${dir} tick ${t}`; assert.deepEqual(strain(m.j, stance), {}, say);
      if (t > 90 && t < 140) { assert.ok(Math.abs(p.slide) > 0.9, say); assert.ok(Math.abs(pose.facts.com[2] - Math.tan(pose.facts.tilt) * (pose.facts.com[1] - DECK)) < 0.12, say); assert.ok(Math.sign(p.slide) * at(m, J.HIPS)[2] > 0.2, `${say}: not leaning against the push`); }
      if (was && t > 5) for (let i = 0; i < 51; i++) assert.ok(Math.abs(m.j[i] - was[i]) < 0.06, `${say}: joint ${(i / 3) | 0} jumps`); was = Float32Array.from(m.j);
    });
  }
});

test('the shoulders start a slide, lock, and turn back to stop it; on the heels the back arm swings forward, then is pulled back', () => {
  const ramp = (t, a, n, x, y) => x + (y - x) * Math.min(1, Math.max(0, (t - a) / n)), CY = 4, PY = 3, BACK = 13, mean = (l, a, b, f) => l.slice(a, b).reduce((n, o) => n + f(o), 0) / (b - a);
  for (const stance of [1, -1]) for (const edge of [1, -1]) { // 1 the heels: right for goofy, left for regular
    const dir = edge * stance, l = []; ride({ stance, v: 13.4, ticks: 160, f: (t) => ({ steer: Math.round(dir * ramp(t, 45, 14, 0, 118)), thr: Math.round(ramp(t, 40, 14, 85, -28)), btn: t >= 50 ? 4 : 0 }) }, (t, { p, pose }) => l.push({ twist: pose.at[CY] - pose.at[PY], road: pose.at[CY] - edge * Math.abs(p.slide), arm: pose.at[BACK] }));
    const say = `stance ${stance} edge ${edge}`, twist = (o) => o.twist * edge, start = mean(l, 38, 45, twist), going = mean(l, 62, 72, twist), held = mean(l, 115, 140, twist);
    assert.ok(going < start - 0.15, `${say}: shoulders do not lead`); assert.ok(held > going + 0.3, `${say}: shoulders do not come back to stop it`);
    const road = l.slice(110, 145).map((o) => o.road); assert.ok(Math.max(...road) - Math.min(...road) < 0.2, `${say}: shoulders not locked to the road by ${Math.max(...road) - Math.min(...road)}`);
    if (edge > 0) assert.ok(mean(l, 68, 78, (o) => o.arm) > 0.75 && mean(l, 115, 140, (o) => o.arm) < -0.1, `${say}: back arm`);
  }
});

test('twice the same ride, the same body', () => {
  const run = () => { let last; ride({ ticks: 200, f: (t) => ({ steer: Math.round(110 * Math.sin(t / 21)), thr: 30, btn: t % 90 > 60 ? 4 : 0 }) }, (t, { m }) => { last = Array.from(m.j); }); return last; }; assert.deepEqual(run(), run());
});

test('a tuck is low with the back flat and both hands behind it; a glove down has the hand inside the turn on the road', () => {
  const ramp = (t, a, n, x, y) => x + (y - x) * Math.min(1, Math.max(0, (t - a) / n));
  for (const stance of [1, -1]) {
    ride({ stance, v: 15, ticks: 120, f: (t) => ({ steer: 0, thr: Math.round(ramp(t, 10, 30, 0, 110)), btn: 0 }) }, (t, { m }) => { if (t < 100) return; const h = at(m, J.HIPS), c = at(m, J.CHEST); assert.ok(h[1] < 0.66 && c[1] - h[1] < 0.24, `hips ${h[1]} chest ${c[1]}`); for (const i of [J.HANDN, J.HANDT]) assert.ok(at(m, i)[0] < c[0] - 0.1 && at(m, i)[1] > h[1], 'hand not behind the back'); });
    for (const dir of [1, -1]) ride({ stance, v: 13.4, ticks: 140, f: (t) => ({ steer: Math.round(dir * ramp(t, 45, 14, 0, 118)), thr: Math.round(ramp(t, 8, 20, 0, 108)), btn: t >= 50 ? 4 : 0 }) }, (t, { m }) => {
      if (t < 95) return; const hands = [at(m, J.HANDN), at(m, J.HANDT)], down = hands.findIndex((q) => q[1] < 0.1); assert.equal(down, dir * stance > 0 ? 0 : 1, `stance ${stance} turn ${dir}`); assert.ok(hands[down][2] * dir > 0.35, 'hand not inside the turn'); assert.ok(hands[1 - down][1] > 0.3, 'both hands down');
    });
  }
});
