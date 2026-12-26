/** Pushing, tricks and falls of the new skater (site/v3/game/skater/rider.js), and the body that draws them. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCourse } from '../../spikes/active_rider/course.js';
import { createRider, MOVE, RIDER, FOOT, LEFT, RIGHT } from '../../site/v3/game/skater/rider.js';
import { createPose } from '../../site/v3/game/render/pose.js';
import { J } from '../../site/v3/game/render/rig.js';
import { strain } from '../../site/v3/game/render/human.js';

const flat = createCourse({ bumps: [], halfW: 400, grade: 0 }), JUMP = 1, TRICK = 2, PUSH = 16;
function ride({ v = 6, ticks = 160, stance = 1, f, each = null, draw = false, course = flat }) {
  const r = createRider(course), said = [], pose = createPose(), m = { j: new Float32Array(51) }, p = {}; r.opt.stance = stance; r.place(0, 0, 0, v);
  for (let t = 0; t < ticks; t++) { const s0 = { x: r.s.x, foot: r.m.foot }; r.step(f(t, r), (o) => said.push(o)); if (draw) { r.show(p); pose(m, p, 1 / 60, p.slide || 0); } each?.(t, r, m, p, s0, pose); } return { r, said, m, p };
}
const kick = (thr, from = 5, n = 25) => (t) => ({ steer: 0, thr: t >= from && t < from + n ? thr : 0, btn: t >= from && t < from + n ? PUSH : 0 });
const pop = (low, snap, flip = null, at = 50, turn = 0) => (t) => ({ steer: flip && t === at ? flip[0] : t > 44 && t < 72 ? turn : 0, thr: t < 40 ? low : t === 41 ? snap : flip && t === at ? flip[1] : 0, btn: t === 40 ? JUMP : flip && t === at ? TRICK : 0 });

test('a push: harder is faster, it gives less the faster you go, and nothing past what a leg can follow', () => {
  const gain = (v, thr) => ride({ v, ticks: 70, f: kick(thr) }).r.s.speed - ride({ v, ticks: 70, f: () => ({ steer: 0, thr: 0, btn: 0 }) }).r.s.speed;
  assert.ok(gain(0, 79) > gain(0, 25) + 0.5); let was = 9; for (const v of [0, 2, 4, 6]) { const g = gain(v, 79); assert.ok(g < was && g > 0.2, `${v}: ${g}`); was = g; } assert.ok(Math.abs(gain(9, 79)) < 0.05);
});

test('the pushing foot stays where it landed on the road', () => {
  for (const stance of [1, -1]) { let at = null, n = 0, worst = 0; ride({ v: 3, ticks: 70, stance, draw: true, f: kick(79), each: (t, r, m) => { // toes in the frame of the board, drawn 1.0625 times life size
    if (r.m.foot !== FOOT.DOWN) { at = null; return; } const x = r.s.x + m.j[J.TOET * 3] * 1.0625; assert.ok(m.j[J.TOET * 3 + 1] < 0.08, 'foot above the road'); if (at != null) { worst = Math.max(worst, Math.abs(x - at)); n++; } at = x; } }); assert.ok(n > 5 && worst < 0.02, `${n} ${worst}`); }
});

test('an ollie goes higher from a deeper crouch and a harder flick; the trick is named by what the board did', () => {
  const high = (low, snap) => { let h = 0; ride({ f: pop(low, snap), each: (t, r) => { h = Math.max(h, r.m.b); } }); return h; }; const small = high(0, 57), hard = high(0, 127), deep = high(100, 127); assert.ok(small > 0.2 && hard > small + 0.05 && deep > hard + 0.2, `${small} ${hard} ${deep}`);
  for (const [flip, name] of [[null, 'Ollie'], [[0, 0], 'Kickflip'], [[-127, 0], 'Heelflip'], [[127, 0], 'Pop shove-it'], [[0, 127], '360 flip'], [[0, -127], 'Impossible']]) for (const [low, snap] of [[0, 57], [100, 127]]) { const { r, said } = ride({ f: pop(low, snap, flip) }); assert.equal(said.at(-1).name, name, `${name} ${low} ${snap}`); assert.equal(r.m.move, MOVE.RIDE); }
  const turned = ride({ f: pop(100, 127, null, 0, 127) }); assert.equal(turned.said[0].name, 'Ollie 180'); assert.ok(turned.r.s.fakie);
});

test('flicked too late there is no time for the board to come round, and it is a fall, not a kickflip', () => {
  const late = ride({ ticks: 110, f: pop(0, 57, [0, 0], 70) }); assert.equal(late.said.length, 1); assert.notEqual(late.said[0].name, 'Kickflip');
});

test('a fall is saved: run out when slow, knees or seat when fast, and then up on the board again and able to push', () => {
  for (const stance of [1, -1]) for (const [v, how] of [[4, 0], [11, 1]]) {
    const { r, said } = ride({ v, stance, ticks: 600, f: (t) => (t > 480 ? kick(79, 490)(t) : pop(90, 110)(t)), each: (t, q) => { if (q.m.move === MOVE.AIR && q.m.fly === 12) { q.m.free = true; q.m.goR = 1; q.m.wr = 5; } } });
    assert.equal(said[0].name, null); assert.equal(r.m.how, how); assert.equal(r.m.move, MOVE.RIDE); assert.ok(r.s.speed > 1.5, `${r.s.speed}`);
  }
});

test('ordinary slides, 180s and quick changes of side never throw him off', () => {
  const hill = createCourse({ bumps: [], halfW: 400, grade: 0.08 }), ramp = (t, a, n, x, y) => x + (y - x) * Math.min(1, Math.max(0, (t - a) / n));
  const thumbs = { held: (t) => [ramp(t, 40, 14, 0, 127), t > 46 ? 4 : 0], half: (t) => [t < 100 ? ramp(t, 40, 25, 0, 127) : 0, t > 46 && t < 100 ? (t === 99 ? 6 : 4) : 0], full: (t) => [t < 100 ? ramp(t, 40, 25, 0, 127) : 0, t > 46 && t < 100 ? (t === 99 ? 14 : 4) : 0], back: (t) => [t < 80 ? ramp(t, 40, 4, 0, 127) : ramp(t, 80, 3, 127, -127), t > 42 ? 4 : 0] };
  for (const k in thumbs) for (const v of [8, 14, 20]) for (const thr of [-30, 60]) ride({ v, ticks: 200, course: hill, f: (t) => { const [steer, btn] = thumbs[k](t); return { steer: Math.round(steer), thr, btn }; }, each: (t, r) => assert.ok(r.m.move < MOVE.FALL, `${k} at ${v}, tick ${t}: fell`) });
});

/* Falls out of a slide. mph, how low, and what the thumb does from tick 70 of a slide that is held out */
const HILL = createCourse({ bumps: [], halfW: 1e5, grade: 0.08 }), up = (t, from, n) => Math.min(1, Math.max(0, (t - from) / n));
const slid = (mph, f, more = {}) => { let most = 0, fell = 0; const q = ride({ v: mph / 2.237, ticks: 200, course: HILL, ...more, f: (t) => { const [steer, thr, btn = 4] = f(t); return { steer: Math.round((more.d || 1) * steer), thr: Math.round(thr), btn: t > 22 ? btn : 0 }; }, each: (t, r, ...a) => { most = Math.max(most, r.slider.spilt()); if (r.m.move === MOVE.FALL && !fell) fell = r.m.why; more.each?.(t, r, ...a); } }); return { ...q, most, fell }; };
const hold = (thr) => (t) => [up(t, 20, 8) * 127, typeof thr === 'function' ? thr(t) : thr], TALL = -100;
/* from a lean to one side straight into a slide to the other, thrown at tick 50 */
const over = (thr) => (t) => [t < 50 ? up(t, 20, 18) * -100 : t < 58 ? -100 + (t - 50) * 28 : 127, thr, t > 50 ? 4 : 0];
const both = (f) => { for (const d of [1, -1]) for (const stance of [1, -1]) f({ d, stance }); };

test('balance: standing tall a quick slide throws him over the board; with his knees bent he holds it, and the lower the easier', () => {
  both((o) => { const q = slid(42, hold(TALL), o); assert.equal(q.fell, 8, JSON.stringify(o)); assert.equal(q.said.at(-1).fell, 'High side'); assert.equal(q.r.m.how, q.r.m.v0 < RIDER.runs ? 0 : 1); assert.ok(q.r.m.bx < -0.8, 'the board stays behind'); });
  for (const f of [hold, over]) for (const mph of [18, 24, 28, 34, 42]) { let was = 1; for (const thr of [0, 60, 110]) { const q = slid(mph, f(thr)); assert.ok(!q.fell && q.most < was, `${mph} ${thr}: ${q.most}`); was = q.most; } assert.ok(was < 0.25, `${mph}: ${was}`); }
});

test('balance: shooting up tall out of a crouch in a slide he leans on a push that is gone, and the board slides from under him', () => {
  const rise = (to) => hold((t) => (t < 36 ? 120 : t < 42 ? 120 + ((to - 120) * (t - 36)) / 6 : to));
  both((o) => { const q = slid(42, rise(TALL), o); assert.equal(q.fell, 9, JSON.stringify(o)); assert.equal(q.said.at(-1).fell, 'Low side'); assert.equal(q.r.m.how, q.r.m.v0 < RIDER.runs ? 0 : o.d * o.stance > 0 ? 2 : 1, 'on his heels he sits down, on his toes it is knees and gloves'); assert.ok(q.r.m.bx > 1.4, 'the board shoots ahead'); }); assert.equal(slid(34, rise(0)).fell, 0, 'up, but with his knees bent');
});

test('no fall without a warning: he totters first, sinking down in that time saves him, and the ride itself is not touched', () => {
  const rise = hold((t) => (t < 36 ? 120 : t < 42 ? 120 - (220 * (t - 36)) / 6 : TALL)); for (const [f, mph] of [[hold(TALL), 24], [rise, 34], [over(-50), 38]]) for (const late of [0, 20, 36, 99]) {
    let n = 0, sunk = false, out = 0; const r = createRider(HILL), free = createRider(HILL); free.opt.falls = 0; for (const q of [r, free]) q.place(0, 0, 0, mph / 2.237);
    for (let t = 0; t < 200 && !out; t++) { const [steer, thr, btn = 4] = f(t); if (r.s.totter > 0) { n++; if (n > late) sunk = true; } const i = { steer: Math.round(steer), thr: sunk ? 60 : Math.round(thr), btn: t > 22 ? btn : 0 }; for (const q of [r, free]) q.step(i, () => {}); if (r.m.move === MOVE.FALL) out = r.m.why; else assert.equal(r.s.x, free.s.x); }
    if (late === 99) assert.ok(out && n >= 40, `${mph}: ${n} ticks of warning`); else { assert.equal(out, 0, `${mph}, ${late} ticks late`); assert.equal(r.s.saved, 1, `${mph}, ${late} ticks late: ${n}`); assert.equal(r.s.totter, 0); }
  }
  for (const f of [hold, over]) for (const mph of [18, 28, 38]) assert.equal(slid(mph, f(110)).r.s.saved, 0, 'low, nothing to save');
});

test('skill: a better rider has longer to save it and sinks less for it; a new one is shaky after a save, and the next hard move is worse', () => {
  const go = (skill, late, to) => { const r = createRider(HILL); r.opt.skill = skill; r.place(0, 0, 0, 36 / 2.237); let n = 0; for (let t = 0; t < 200; t++) { const [steer, thr] = hold(TALL)(t); if (r.s.totter > 0) n++; r.step({ steer: Math.round(steer), thr: n > late ? to : thr, btn: t > 22 ? 4 : 0 }, () => {}); if (r.m.move === MOVE.FALL) return -1; } return 1; };
  assert.deepEqual([0, 0.6, 1].map((k) => go(k, 20, 110)), [1, 1, 1]); assert.deepEqual([0, 0.6, 1].map((k) => go(k, 34, 110)), [-1, 1, 1]); assert.deepEqual([0, 0.6, 1].map((k) => go(k, 52, 110)), [-1, -1, 1]); assert.deepEqual([0, 0.6, 1].map((k) => go(k, 5, 0)), [-1, -1, 1], 'only a little lower');
  const again = (skill) => { const r = createRider(HILL); r.opt.skill = skill; r.place(0, 0, 0, 12); r.s.shaky = 0; let k = 0; for (let t = 0; t < 30; t++) { if (t === 10) { r.s.totter = 1; r.s.sinkTo = -1; } r.step({ steer: 0, thr: 0, btn: 0 }, () => {}); k = Math.max(k, r.s.shaky); } return k; };
  assert.ok(again(0) > 0.4 && again(0.6) === 0 && again(1) === 0);
});

test('a gut feeling: when his feet or balance suddenly go he drops by himself, a better rider sooner, and an expert may never wobble', () => {
  const go = (skill, f, mph) => { const r = createRider(HILL), free = createRider(HILL); r.opt.skill = skill; free.opt.falls = 0; for (const q of [r, free]) q.place(0, 0, 0, mph / 2.237); let first = 0, wobbled = 0, low = -2; for (let t = 0; t < 130 && r.m.move === MOVE.RIDE; t++) { const [steer, thr] = f(t), i = { steer: Math.round(steer), thr: Math.round(thr), btn: t > 22 ? 4 : 0 }; for (const q of [r, free]) q.step(i, () => {}); if (r.m.move === MOVE.RIDE) { assert.equal(r.s.x, free.s.x); assert.equal(r.s.low, free.s.low); } if (r.s.gut > 0.3 && !first) first = t; if (r.s.totter > 0) wobbled = 1; const o = {}; r.show(o); low = Math.max(low, t > 40 ? o.low - r.s.low : -2); } return { first, wobbled, low }; };
  const [a, b, c] = [0, 0.6, 1].map((k) => go(k, hold(TALL), 26)); assert.ok(a.first > b.first && b.first > c.first && c.first > 0, `${a.first} ${b.first} ${c.first}`); assert.ok(a.wobbled && !c.wobbled); assert.ok(c.low > 0.3, 'drawn dropping');
  assert.equal(go(1, hold(60), 26).first, 0, 'nothing to be afraid of');
});

test('his shoes: more push than they can hold and they slide across the board, then off it; if it stops in time he shuffles back', () => {
  both((o) => { let far = 0, last = 0; const q = slid(38, over(-50), { ...o, each: (t, r) => { const k = r.slider.skidded(); if (r.m.move !== MOVE.RIDE) return; assert.ok(Math.abs(k - last) < 0.25, `${t}: ${last} ${k}`); far += k > 0.1 ? 1 : 0; last = k; } }); assert.equal(q.fell, 11, JSON.stringify(o)); assert.equal(q.said.at(-1).fell, 'Feet slid off'); assert.ok(far > 4, `${far} ticks to see it coming`); });
  const r = createRider(HILL); r.place(0, 0, 0, 12); let most = 0; for (let t = 0; t < 400; t++) { r.step({ steer: Math.round(up(t, 20, 8) * (1 - up(t, 60, 20)) * 127), thr: -20, btn: t > 22 && t < 80 ? 4 : 0 }, () => {}); assert.equal(r.m.move, MOVE.RIDE); most = Math.max(most, r.slider.skidded()); } assert.ok(most > 0.2 && r.slider.skidded() < 0.05, `${most} ${r.slider.skidded()}`);
});

test('the higher he stands and the bigger the move, the nearer to a fall; how easily he falls can be set', () => {
  const spin = (kind, thr) => (t) => [t < 40 ? up(t, 20, 8) * 127 : 0, thr, t > 22 && t < 40 ? 4 : t === 40 ? kind : 0], used = (f, easy = 1) => { const r = createRider(HILL); r.opt.falls = easy; r.place(0, 0, 0, 12.5); let k = 0; for (let t = 0; t < 160 && r.m.move === MOVE.RIDE; t++) { const [steer, thr, btn] = f(t); r.step({ steer: Math.round(steer), thr, btn }, () => {}); k = Math.max(k, r.slider.spilt(), r.slider.skidded()); } return k; };
  const full = [110, 60, 0, -50].map((thr) => used(spin(14, thr))); for (let i = 1; i < 4; i++) assert.ok(full[i] > full[i - 1], `${full}`); assert.ok(full[0] < 0.2 && full[3] > 0.6, `${full}`); assert.ok(used(spin(6, 0)) < full[2] + 0.05, 'a 180'); const easy = [0.7, 1, 1.3].map((k) => used(hold(0), k)); assert.ok(easy[0] < easy[1] && easy[1] < easy[2], `${easy}`);
});

/* spins one after another, every gap ticks */
const spins = (kind, gap, low, mph, body = 1, ticks = 900) => { const r = createRider(HILL); r.opt.body = body; r.place(0, 0, 0, mph / 2.237); let done = 0, why = 0, least = 1; for (let t = 0; t < ticks && !why; t++) { const c = t % gap, d = Math.floor(t / gap) % 2 ? -1 : 1; r.step({ steer: Math.round((c < 8 ? c / 8 : c < 20 ? 1 : 0) * 127 * d), thr: low, btn: c > 2 && c < 20 ? 4 : c === 20 ? kind : 0 }, (o) => { if (/180|360/.test(o.name || '')) done++; }); least = Math.min(least, r.s.fuel); if (r.m.move === MOVE.FALL) why = r.m.why; } return { done, why, least }; };
test('energy: one spin, or spins with a breath between, always come round; one after another he runs out and the board stops side on under him', () => {
  for (const mph of [18, 28, 40]) for (const low of [0, 70]) { for (const kind of [6, 14]) { const q = spins(kind, 170, low, mph, 1, 170); assert.ok(!q.why && q.least > 0.2, `${kind} ${mph} ${low}`); } assert.equal(spins(6, 90, low, mph).why, 0, '180s'); if (mph > 20) assert.equal(spins(14, 170, low, mph, 1, 500).why, 0, '360s with rests'); }
  for (const mph of [20, 28, 36]) { const q = spins(14, 90, 0, mph); assert.equal(q.why, 10, `${mph}`); assert.ok(q.done >= 2, `${q.done}`); assert.ok(spins(14, 90, 0, mph, 2).done > q.done, 'a stronger one lasts longer'); }
});

test('falls from slides: he gets up and rides on, saves and loads, and can be told not to fall', () => {
  for (const [f, mph] of [[hold(TALL), 24], [hold((t) => (t < 36 ? 120 : TALL)), 34], [over(-50), 38]].map(([g, m]) => [(t) => (t < 200 ? g(t) : [0, 0, 0]), m])) { let was = null; const q = slid(mph, f, { ticks: 700, draw: true, each: (t, r, m) => { assert.ok(m.j.every(Number.isFinite)); if (was) for (let i = 0; i < 51; i += 3) assert.ok(Math.hypot(m.j[i] - was[i], m.j[i + 1] - was[i + 1], m.j[i + 2] - was[i + 2]) < 0.2, `${t}: joint ${i / 3} jumps`); was = Float32Array.from(m.j); } }); assert.ok(q.fell); assert.equal(q.r.m.move, MOVE.RIDE); assert.equal(q.r.s.over, 0); }
  const a = createRider(HILL), b = createRider(HILL), go = (r, t) => { const [steer, thr, btn] = [...hold(TALL)(t), t > 22 ? 4 : 0]; r.step({ steer: Math.round(steer), thr, btn }, () => {}); }; a.place(0, 0, 0, 24 / 2.237); for (let t = 0; t < 40; t++) go(a, t); assert.ok(a.s.jolt !== 0 && a.s.fuel < 1); b.load(a.save()); for (let t = 40; t < 160; t++) { go(a, t); go(b, t); } assert.equal(a.hash(), b.hash()); assert.equal(a.m.move, MOVE.FALL);
  const c = createRider(HILL); c.opt.falls = 0; c.place(0, 0, 0, 24 / 2.237); for (let t = 0; t < 160; t++) { go(c, t); assert.equal(c.m.move, MOVE.RIDE); } assert.equal(c.s.fuel, 1);
});

test('no joint past its limit and nothing jumps, in every move, both stances', () => {
  const list = { push: { v: 0, ticks: 200, f: (t) => (t < 90 ? kick(50, 20, 14)(t) : kick(79, 100, 30)(t)) }, mongo: { v: 0, ticks: 260, f: (t, r) => { const i = t < 90 ? kick(50, 20, 14)(t) : t < 160 ? kick(79, 100, 30)(t) : kick(60, 165, 20)(t); if (i.btn && t < 160) i.btn |= r.opt.stance > 0 ? 4 : 8; return i; } }, kickflip: { f: pop(90, 110, [0, 0], 52) }, turn: { f: pop(90, 110, null, 0, 127) }, ...Object.fromEntries([[1, 'heels'], [-1, 'toes']].map(([way, on]) => [`pivot on the ${on}`, { v: 2.2, ticks: 170, f: (t, r) => ({ steer: t > 20 && t < 120 ? 127 * way * r.opt.stance : 0, thr: t > 20 && t < 120 ? -80 : 0, btn: 0 }) }])), manual: { ticks: 150, f: (t, r) => ({ steer: 0, thr: r.m.move === MOVE.MANUAL ? Math.max(-127, Math.min(127, Math.round(-(r.m.bal * 170 + r.m.balV * 50)))) : -60, btn: t > 30 ? TRICK : 0 }) } };
  for (const k in list) for (const stance of [1, -1]) { let was = null; ride({ ...list[k], stance, draw: true, each: (t, r, m) => { const say = `${k}, stance ${stance}, tick ${t}`; assert.ok(m.j.every(Number.isFinite), say); for (const [name, d] of Object.entries(strain(m.j, stance))) assert.ok(d < 10, `${say}: ${name} ${d}`); if (was) for (let i = 0; i < 51; i += 3) assert.ok(Math.hypot(m.j[i] - was[i], m.j[i + 1] - was[i + 1], m.j[i + 2] - was[i + 2]) < 0.2, `${say}: joint ${i / 3} jumps`); was = Float32Array.from(m.j); } }); }
});

test('a pivot on the back wheels turns tighter than the trucks can, about half a turn at most, with the nose up, and then he rolls on', () => {
  const lean = (thr, from = 10, to = 90) => (t) => ({ steer: t >= from && t < to ? 127 : 0, thr: t >= from && t < to ? thr : 0, btn: 0 });
  for (const v of [1, 2, 2.5]) { const go = (thr) => { let round = 9, nose = 0; const q = ride({ v, ticks: 150, f: lean(thr), each: (t, r) => { if (r.s.r) round = Math.min(round, r.s.speed / Math.abs(r.s.r)); nose = Math.max(nose, r.m.th); } }); return { ...q, round, nose }; }; const a = go(-80), b = go(0);
    assert.ok(a.nose > 0.25 && b.nose === 0, `${v}: ${a.nose} ${b.nose}`); assert.equal(b.said.length, 0); const deg = parseFloat(a.said[0].got); assert.equal(a.said[0].name, 'Pivot'); assert.ok(deg > 150 && deg < 190, `${v}: ${deg}`); assert.ok(a.round < b.round * 0.9, `${v}: ${a.round} m round, on four wheels ${b.round}`); assert.equal(a.r.m.move, MOVE.RIDE); assert.equal(a.r.s.swing, 0); assert.ok(a.r.s.speed <= v && a.r.m.th < 0.02); }
});

test('a pivot is only for slow riding, and only when it is asked for', () => {
  const pivoted = (o) => { let n = 0; ride({ ...o, each: (t, r) => { if (r.m.move === MOVE.PIVOT) n++; } }); return n; }, back = (t) => ({ steer: t > 10 ? 127 : 0, thr: t > 10 ? -80 : 0, btn: 0 });
  assert.ok(pivoted({ v: 2, ticks: 60, f: back }) > 20); assert.equal(pivoted({ v: 5, ticks: 60, f: back }), 0);
  assert.equal(pivoted({ v: 4.2, ticks: 900, f: back }), 0, 'a carve held until it is slow stays one');
  for (const thr of [0, 60, 127]) assert.equal(pivoted({ v: 2, ticks: 60, f: (t) => ({ steer: 127, thr, btn: 0 }) }), 0);
  for (const v of [6, 9]) for (const thr of [-80, 0, 60]) assert.equal(pivoted({ v, ticks: 500, f: (t) => ({ steer: t > 10 ? 127 : 0, thr: t > 10 ? thr : 0, btn: t > 10 ? 4 : 0 }) }), 0, `a slide from ${v} held to its end`);
  const save = (t) => ({ ...back(t) }), a = ride({ v: 2, ticks: 120, f: save }).r, b = createRider(flat); let kept; ride({ v: 2, ticks: 31, f: save, each: (t, r) => { if (t === 30) kept = r.save(); } }); b.load(kept); for (let t = 31; t < 120; t++) b.step(save(t)); assert.equal(a.hash(), b.hash());
});

test('the same thumb, the same ride; saved in mid-air it goes on the same', () => {
  const f = pop(100, 127, [0, 127]), a = ride({ f }).r, b = createRider(flat); let kept; ride({ ticks: 65, f, each: (t, r) => { if (t === 64) kept = r.save(); } }); b.load(kept); for (let t = 65; t < 160; t++) b.step(f(t)); assert.equal(a.hash(), b.hash());
});

test('a manual ends: left alone he tips off it, kept in balance it ends when he is out of speed, and the board comes down flat again', () => {
  const start = (t) => ({ steer: 0, thr: t === 5 ? -60 : 0, btn: t === 5 ? TRICK : 0 }), hold = (t, r) => (t <= 5 ? start(t) : { steer: 0, thr: Math.max(-127, Math.min(127, Math.round(-(r.m.bal * 3 + r.m.balV) * 127))), btn: 0 }); // what a steady thumb does: against where he tips
  for (const [say, f, v, longest] of [['left alone', start, 6, 200], ['kept in balance', hold, 3, 3000]]) {
    let n = 0; const { r } = ride({ v, ticks: longest + 400, f, each: (t, q) => { if (q.m.move === MOVE.MANUAL) n++; } });
    assert.ok(n > 10 && n < longest, `${say}: ${n} ticks`); assert.equal(r.m.move, MOVE.RIDE, say); if (f === hold) assert.ok(r.s.speed < 0.8, `${say}: ${r.s.speed} m/s`);
  }
  const { r, said } = ride({ v: 3, ticks: 40, f: start }); r.m.bal = 1.1; r.step({ steer: 0, thr: 0, btn: 0 }, (o) => said.push(o)); assert.equal(r.m.move, MOVE.RIDE, 'the nose down on the road ends it too'); assert.ok(r.m.th > 0.05); for (let t = 0; t < 40; t++) r.step({ steer: 0, thr: 0, btn: 0 }); assert.ok(r.s.speed > 1.5 && r.m.th < 0.01 && r.m.b < 0.01, `level again: ${r.m.th} ${r.m.b}`);
});

test('a big push is drawn out, for a moment and not for long: the leg held behind him and the chest low over the front foot; a small one is not, and a thumb that wants something else ends it', () => {
  const line = (thr, then = null) => { let high = 0, held = 0, low = 9; ride({ v: 3, ticks: 150, draw: true, f: (t) => (then && t > 38 ? then : kick(thr, 5, 30)(t)), each: (t, r, m) => { const toe = m.j[J.TOET * 3 + 1], back = -m.j[J.TOET * 3]; if (toe > 0.35 && back > 0.6) { held++; low = Math.min(low, m.j[J.HEAD * 3 + 1] - m.j[J.TOET * 3 + 1]); } high = Math.max(high, toe); } }); return { high, held, low }; };
  const big = line(79), small = line(30), cut = line(79, { steer: 100, thr: 0, btn: 0 }); assert.ok(big.held > 14 && big.held < 26 && big.low < 0.75, JSON.stringify(big)); assert.equal(small.held, 0, JSON.stringify(small)); assert.ok(cut.held < big.held - 5, `${cut.held} ${big.held}`);
});

test('pushing, the arms swing against the leg: that side’s hand goes ahead of him and the other one trails, with either foot', () => {
  for (const stance of [1, -1]) for (const mongo of [0, 1]) {
    let best = 0, most = -9; ride({ v: 3, ticks: 110, stance, draw: true, f: (t) => { const i = { ...kick(79, 5, 30)(t) }; if (i.btn && mongo) i.btn |= stance > 0 ? RIGHT : LEFT; return i; }, each: (t, r, m) => { const g = r.m.mongo ? 0 : 1, foot = -m.j[(J.TOEN + g) * 3], gap = m.j[(J.HANDN + g) * 3] - m.j[(J.HANDN + 1 - g) * 3]; if (foot > most) { most = foot; best = gap; } } });
    assert.ok(most > 0.6 && best > 0.25, `stance ${stance} mongo ${mongo}: foot ${most} hands ${best}`);
  }
});

test('nobody tells the arms when to swing: they answer the turning of the leg, so a bigger push swings them more, they turn him the other way, and they stop with it', () => {
  const go = (thr) => { // round: how fast a pair of limbs, seen from the hips, goes round him
    let wide = 0, last = 0, held = 0, against = 0, was = null; ride({ v: 3, ticks: 260, draw: true, f: kick(thr, 5, 30), each: (t, r, m, p, s0, pose) => {
      if (r.m.foot === FOOT.BEHIND) held++; const c = pose.counter; wide = Math.max(wide, Math.abs(c.arm)); last = c.arm * c.w;
      const round = (a) => [a, a + 1].reduce((sum, i) => { const at = (j, n) => j[i * 3 + n] - j[J.HIPS * 3 + n]; return sum + at(m.j, 2) * (at(m.j, 0) - at(was, 0)) - at(m.j, 0) * (at(m.j, 2) - at(was, 2)); }, 0);
      if (was && r.m.foot === FOOT.BEHIND) against += round(J.ANKN) * round(J.HANDN) < 0 ? 1 : 0; was = [...m.j]; } }); return { wide, last, held, against }; };
  const small = go(25), big = go(79), said = JSON.stringify([small, big]); assert.ok(big.wide > small.wide + 0.1 && big.wide > 0.6 && Math.abs(big.last) < 0.02, said); assert.ok(big.against > big.held * 0.6, said); assert.ok(big.held < 32, said);
});

test('the knee of the leg behind him points at the road, never out to the side, the leg is long in a big push, and it comes home without a jerk', () => {
  for (const stance of [1, -1]) for (const mongo of [0, 1]) for (const thr of [50, 79]) {
    let side = 0, bent = 0, jerk = 0, was = null; ride({ v: 3, ticks: 110, stance, draw: true, f: (t) => { const i = { ...kick(thr, 5, 30)(t) }; if (i.btn && mongo) i.btn |= stance > 0 ? RIGHT : LEFT; return i; }, each: (t, r, m) => {
      if (r.m.foot !== FOOT.BEHIND && r.m.foot !== FOOT.BACK) { was = null; return; } const g = r.m.mongo ? 0 : 1, at = (i) => [0, 1, 2].map((n) => m.j[(i + g) * 3 + n]), h = at(J.HIPN), k = at(J.KNEEN), a = at(J.ANKN), leg = a.map((x, n) => x - h[n]), l2 = leg.reduce((s, x) => s + x * x, 0), on = leg.reduce((s, x, n) => s + x * (k[n] - h[n]), 0) / l2, bend = 2 * Math.acos(Math.min(1, Math.sqrt(l2) / 0.88)) * 180 / Math.PI;
      if (r.m.foot === FOOT.BEHIND && r.m.ft > 0.12) { side = Math.max(side, Math.abs(k[2] - h[2] - leg[2] * on)); bent = Math.max(bent, r.m.ft > 0.2 ? bend : 0); } if (was != null && !mongo) jerk = Math.max(jerk, Math.abs(bend - was)); was = bend; } });
    const said = `stance ${stance} mongo ${mongo} thr ${thr}: side ${side} bent ${bent} jerk ${jerk}`; assert.ok(side < 0.06 && jerk < 9, said); if (thr === 79) assert.ok(bent < 45, said);
  }
});
