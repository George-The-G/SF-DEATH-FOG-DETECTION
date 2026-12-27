/** The body posed by rules (site/v3/game/render/pose.js): the weight must sit where the feet can hold it. A lean the wrong way for the turn fails here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSlider } from '../../site/v3/game/skater/slide.js';
import { createRider } from '../../site/v3/game/skater/rider.js';
import { createCourse } from '../../spikes/active_rider/course.js';
import { createPose, GRABS } from '../../site/v3/game/render/pose.js';
import { createAhead } from '../../site/v3/game/skater/ahead.js';
import { DECK, J } from '../../site/v3/game/render/rig.js';
import { newThumb } from '../../site/v3/game/ui/hand.js';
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
      if (was && t > 5) for (let i = 0; i < 51; i++) assert.ok(Math.abs(m.j[i] - was[i]) < (i < J.ELBN * 3 ? 0.07 : 0.09), `${say}: joint ${(i / 3) | 0} jumps`); was = Float32Array.from(m.j);
    });
  }
});

test('the shoulders start a slide, lock, and turn back to stop it; on the heels the back arm swings forward, then is pulled back', () => {
  const ramp = (t, a, n, x, y) => x + (y - x) * Math.min(1, Math.max(0, (t - a) / n)), CY = 4, PY = 3, BACK = 14, mean = (l, a, b, f) => l.slice(a, b).reduce((n, o) => n + f(o), 0) / (b - a);
  for (const stance of [1, -1]) for (const edge of [1, -1]) { // 1 the heels: right for goofy, left for regular
    const dir = edge * stance, l = []; ride({ stance, v: 13.4, ticks: 160, f: (t) => ({ steer: Math.round(dir * ramp(t, 45, 14, 0, 118)), thr: Math.round(ramp(t, 40, 14, 10, -28)), btn: t >= 50 ? 4 : 0 }) }, (t, { p, pose }) => l.push({ twist: pose.at[CY] - pose.at[PY], road: pose.at[CY] - edge * Math.abs(p.slide), arm: pose.at[BACK] }));
    const say = `stance ${stance} edge ${edge}`, twist = (o) => o.twist * edge, start = mean(l, 38, 45, twist), going = mean(l, 62, 72, twist), held = mean(l, 115, 140, twist);
    assert.ok(going < start - 0.15, `${say}: shoulders do not lead`); assert.ok(held > going + 0.3, `${say}: shoulders do not come back to stop it`);
    const road = l.slice(110, 145).map((o) => o.road); assert.ok(Math.max(...road) - Math.min(...road) < 0.2, `${say}: shoulders not locked to the road by ${Math.max(...road) - Math.min(...road)}`);
    if (edge > 0) { const swing = Math.max(...l.slice(62, 95).map((o) => o.arm)), set = Math.min(...l.slice(50, 66).map((o) => o.arm)); assert.ok(swing > set + 0.15 && mean(l, 115, 140, (o) => o.arm) < swing - 0.2, `${say}: back arm ${set} ${swing}`); } // how far it swings; where it starts from is up to the wind, and how far back it goes to balance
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
      if (t < 105) return; const hands = [at(m, J.HANDN), at(m, J.HANDT)], down = hands.findIndex((q) => q[1] < 0.1); assert.equal(down, dir * stance > 0 ? 0 : 1, `stance ${stance} turn ${dir}`); assert.ok(hands[down][2] * dir > 0.35, 'hand not inside the turn'); assert.ok(hands[1 - down][1] > 0.3, 'both hands down');
    });
  }
});

/* height 0..1, lean (rad, + to the right) and slide (rad) go straight into the body, there and back: from a full tuck to a stand-up lean everything in between must be a pose too */
function sweep(f, seconds, stance = 1) {
  const body = createPose(), m = { j: new Float32Array(51) }, n = Math.round(seconds * 60), there = [], out = { speed: 0, jolt: 0, back: 0, strain: 0 }, p = { stance, fakie: false, speed: 13, light: 0, pop: 0, near: 0, turn: 0, astray: 0, slide: 0 }; let was = null, v0 = null;
  for (let t = -30; t < n; t++) {
    const u = Math.max(0, t) / n * 2, [d, a, sl] = f(u < 1 ? u : 2 - u); Object.assign(p, { deep: d, low: d * 0.95, push: a, slideV: (sl - p.slide) * 60, slide: sl, state: Math.abs(sl) > 0.2 ? 2 : 0 }); body(m, p, DT, sl);
    if (t < 1) { was = Float32Array.from(m.j); continue; } for (const v of Object.values(strain(m.j, stance))) out.strain = Math.max(out.strain, v);
    const v = Array.from(m.j, (x, i) => (x - was[i]) * 60); for (let i = 0; i < 51; i += 3) { out.speed = Math.max(out.speed, Math.hypot(v[i], v[i + 1], v[i + 2])); if (v0) out.jolt = Math.max(out.jolt, 60 * Math.hypot(v[i] - v0[i], v[i + 1] - v0[i + 1], v[i + 2] - v0[i + 2])); }
    v0 = v; was = Float32Array.from(m.j); if (u < 1) there[n - t] = was; else if (there[t] && u < 1.9 && u > 1.1) for (let i = 0; i < J.ELBN * 3; i++) out.back = Math.max(out.back, Math.abs(was[i] - there[t][i])); // the arms have a memory, the rest does not
  }
  return out;
}
test('height, lean and slide are one range: swept slowly or quickly, on both edges, no joint jumps and the way back is the way there', () => {
  for (const stance of [1, -1]) for (const e of [1, -1]) for (const seconds of [12, 2.5]) {
    const all = { }; for (const a of [0, 0.15, 0.35, 0.6]) all[`height at lean ${a}`] = (u) => [u, e * a, 0]; for (const d of [0, 0.35, 0.6, 0.8, 1]) all[`lean at height ${d}`] = (u) => [d, e * 0.65 * u, 0]; for (const d of [0, 0.5, 1]) all[`slide at height ${d}`] = (u) => [d, e * 0.6, e * 1.1 * u]; all['tuck to stand-up lean'] = (u) => [1 - u, e * 0.5 * u, 0];
    for (const [name, f] of Object.entries(all)) { const o = sweep(f, seconds, stance), say = `${name}, stance ${stance} side ${e} in ${seconds} s: ${JSON.stringify(o)}`; assert.ok(o.speed < (seconds > 5 ? 3 : 4.8), say); assert.ok(o.jolt < 150, say); assert.ok(o.strain < 22, say); if (seconds > 5) assert.ok(o.back < 0.25, say); }
  }
});

test('steady in a tuck the hands go behind the back, sooner for a better rider; out of balance they come off it and the inside one goes down', () => {
  const settle = (nerve, f = () => ({}), ticks = 240) => { const body = createPose({ nerve }), m = { j: new Float32Array(51) }, sure = []; for (let t = 0; t < ticks; t++) { body(m, { stance: 1, speed: 13, deep: 1, push: 0, state: 0, near: t < 30 ? 1 : 0, ...f(t) }, DT, 0); sure.push(body.want.sure); } return { sure, m, body }; };
  const when = (o) => o.sure.findIndex((v, t) => t > 30 && v > 0.8); assert.ok(when(settle(0.25)) < when(settle(1.2)) - 30);
  for (const side of [1, -1]) { const o = settle(0.5, (t) => ({ push: side * 0.3 * Math.min(1, Math.max(0, (t - 120) / 60)), astray: t > 190 ? side * 0.25 : 0 }), 215), hands = [at(o.m, J.HANDN), at(o.m, J.HANDT)], low = hands.reduce((a, b) => (a[1] < b[1] ? a : b));
    assert.ok(o.sure[188] > 0.8 && o.sure[214] < 0.1); assert.ok(low[1] < 0.15 && low[2] * side > 0.3, `side ${side}: ${low}`); }
  const out = settle(0.5, (t) => ({ push: 0.3, astray: t > 190 ? -0.25 : 0 }), 215); assert.ok(out.body.want.catch < 0.05, 'reaches down though falling out of the turn');
});

test('balance is one number: small in a smooth carve, larger the harder the ride is broken off, past 1 only when it could not be held; the same every time', () => {
  const ramp = (t, a, n, x, y) => x + (y - x) * Math.min(1, Math.max(0, (t - a) / n)), worst = (f) => { let r = 0; ride({ v: 13.4, ticks: 200, f: (t) => ({ thr: 60, btn: 0, ...f(t) }) }, (t, { p }) => { if (t > 40) r = Math.max(r, p.risk); }); return r; };
  const carve = worst((t) => ({ steer: ramp(t, 60, 40, 0, 80) })), flick = worst((t) => ({ steer: t < 100 ? ramp(t, 60, 4, 0, 110) : ramp(t, 100, 4, 110, -110), thr: 0 })), dropped = worst((t) => ({ steer: t < 100 ? ramp(t, 60, 5, 0, 127) : 0, btn: (t > 62 && t < 100 ? 4 : 0) | (t === 99 ? 2 : 0) }));
  assert.ok(carve < 0.2 && flick > carve + 0.1 && dropped > flick + 0.3, `${carve} ${flick} ${dropped}`); assert.equal(dropped, worst((t) => ({ steer: t < 100 ? ramp(t, 60, 5, 0, 127) : 0, btn: (t > 62 && t < 100 ? 4 : 0) | (t === 99 ? 2 : 0) })));
});

test('tucked through a corner the glove goes down on the inside and the wheels keep rolling; the kick is harder the quicker the lean', () => {
  const ramp = (t, a, n, x, y) => x + (y - x) * Math.min(1, Math.max(0, (t - a) / n));
  for (const stance of [1, -1]) for (const dir of [1, -1]) ride({ stance, v: 13.4, ticks: 260, f: (t) => ({ steer: Math.round(dir * ramp(t, 60, 35, 0, 90) * (t < 150 ? 1 : ramp(t, 150, 40, 1, -1))), thr: Math.round(ramp(t, 10, 30, 0, 110)), btn: 0 }) }, (t, { m, p }) => {
    assert.notEqual(p.state, 2, 'slid'); const hands = [at(m, J.HANDN), at(m, J.HANDT)]; for (const h of hands) assert.ok(h[1] > 0, 'hand under the road');
    const way = t > 120 && t < 145 ? dir : t > 235 ? -dir : 0; if (way) { const down = hands.filter((h) => h[1] < 0.12); assert.equal(down.length, 1, `stance ${stance} turn ${way}`); assert.ok(down[0][2] * way > 0.35, 'hand on the outside'); }
  });
  const shove = (over) => { let most = 0; ride({ v: 12.5, ticks: 110, f: (t) => ({ steer: Math.round(ramp(t, 30, over, 0, 120)), thr: 0, btn: t > 30 + over / 2 ? 4 : 0 }) }, (t, { pose }) => { most = Math.max(most, pose.want.shove); }); return most; };
  const slow = shove(30), quick = shove(3); assert.ok(slow > 0.12 && quick > slow + 0.1, `${slow} ${quick}`);
});

test('waist and knees are two things: fast riding folds the back at the same height, a quick thumb folds it before the knees', () => {
  const back = (m) => { const h = at(m, J.HIPS), c = at(m, J.CHEST); return [h[1], (Math.acos((c[1] - h[1]) / Math.hypot(c[0] - h[0], c[1] - h[1], c[2] - h[2])) * 180) / Math.PI]; };
  const run = (speed, ticks, until) => { const body = createPose(), m = { j: new Float32Array(51) }; for (let t = 0; t < until; t++) body(m, { stance: 1, speed, deep: 0.45 * Math.min(1, Math.max(0, (t - 60) / ticks)), push: 0, state: 0 }, DT, 0); return back(m); };
  const slow = run(4, 30, 260), fast = run(16, 30, 260); assert.ok(fast[1] > slow[1] + 6 && Math.abs(fast[0] - slow[0]) < 0.06, `${slow} ${fast}`);
  const quick = run(10, 4, 74), end = run(10, 4, 260); assert.ok(quick[0] > end[0] + 0.05 && quick[1] > end[1] - 5, `${quick} ${end}`);
});

test('a frame that takes no time does no harm: the first one on a page does not', () => {
  const body = createPose(), m = { j: new Float32Array(51) }, p = { stance: 1, speed: 11, deep: 0, push: 0, state: 0 }; body(m, p, 0, 0); for (let t = 0; t < 60; t++) body(m, { ...p, deep: 1 }, DT, 0); assert.ok(at(m, J.HIPS)[1] < 0.66 && m.j.every(Number.isFinite)); body(m, p, 0, 0); assert.ok(m.j.every(Number.isFinite));
});

test('low on the board the back toes and knee come round toward the nose, more on the toes than on the heels, and the knee stays by the board', () => {
  for (const stance of [1, -1]) {
    const legs = (deep, over) => { // over: + toward the toes
      const pose = createPose(), m = { j: new Float32Array(51) }, p = { stance, speed: 12, slideV: 0, turn: 0, state: 0 };
      for (let t = 0; t < 200; t++) { const u = Math.min(1, t / 60); pose(m, Object.assign(p, { deep: deep * u, low: deep * u * 0.95, push: -stance * over * u }), DT, 0); }
      const way = (a, b) => { const A = at(m, a), B = at(m, b); return Math.atan2(-stance * (B[2] - A[2]), B[0] - A[0]) * 180 / Math.PI; }; // degrees off the nose, + to the toe side
      return { foot: way(J.ANKT, J.TOET), thigh: way(J.HIPT, J.KNEET), out: -stance * at(m, J.KNEET)[2], front: way(J.ANKN, J.TOEN) };
    }, say = (o) => `stance ${stance}: ${JSON.stringify(o)}`, half = legs(0.5, 0), tuck = legs(1, 0), toes = legs(1, 0.6), heels = legs(1, -0.6), stand = legs(0, 0);
    assert.ok(stand.foot > 75, say(stand)); // standing easy he is square to the board
    for (const o of [half, tuck]) { assert.ok(o.foot > 25 && o.foot < 55, say(o)); assert.ok(Math.abs(o.thigh) < 35, say(o)); assert.ok(o.out < 0.2, say(o)); assert.ok(Math.abs(o.front - 45) < 8, say(o)); }
    assert.ok(toes.foot < tuck.foot && heels.foot > tuck.foot + 20, `${say(toes)} ${say(heels)}`); assert.ok(Math.abs(heels.out) < 0.1, say(heels));
  }
});

test('looking ahead: the guess comes true, the ride is not touched, and the rider is nearer the pose he holds when the wheels let go', () => {
  const ramp = (t, a, n, x, y) => x + (y - x) * Math.min(1, Math.max(0, (t - a) / n));
  for (const stance of [1, -1]) for (const dir of [1, -1]) {
    const swipe = (t) => ({ steer: Math.round(dir * ramp(t, 45, 14, 0, 118)), thr: Math.round(t < 40 ? ramp(t, 8, 14, 0, 85) : ramp(t, 40, 14, 85, -28)), btn: t >= 50 ? 4 : 0 });
    const run = (ticks) => {
      const s = createSlider(course), see = createAhead(), pose = createPose(), m = { j: new Float32Array(51) }, p = {}, out = { poses: [], said: [], slid: [], broke: 0, off: 0, jolt: 0 }; s.place(0, 0, 0, 13.4); let was = null, v0 = null;
      for (let t = 0; t < 130; t++) {
        const i = swipe(t); s.step(i, null); s.show(p); p.stance = stance; const h = s.hash(); p.next = ticks ? see(s, course, i, ticks) : null; assert.equal(s.hash(), h);
        pose(m, p, DT, p.slide); if (!out.broke && Math.abs(p.slide) > 0.3) out.broke = t; out.slid.push(p.slide); out.said.push(p.next ? p.next.slide : 0); out.poses.push(Float32Array.from(m.j));
        if (t > 40 && t < 90) out.off = Math.max(out.off, Math.abs(pose.facts.com[2] - 0.02 - Math.tan(-p.push * stance) * (pose.facts.com[1] - DECK)));
        const v = was ? Array.from(m.j, (x, k) => (x - was[k]) * 60) : null; if (v && v0 && t > 5) for (let k = 0; k < 17; k++) out.jolt = Math.max(out.jolt, Math.hypot(...[0, 1, 2].map((n) => v[k * 3 + n] - v0[k * 3 + n])) * 60); was = Float32Array.from(m.j); v0 = v; assert.ok(Math.max(0, ...Object.values(strain(m.j, stance))) < 12);
      }
      const hold = out.poses[out.broke + 45], then = out.poses[out.broke]; out.short = 0; for (const i of [J.HIPS, J.CHEST, J.HEAD, J.KNEEN, J.KNEET, J.SHN, J.SHT]) out.short += Math.hypot(...[0, 1, 2].map((k) => hold[i * 3 + k] - then[i * 3 + k])) / 7; return out;
    };
    const off = run(0), on = run(24), say = `stance ${stance} dir ${dir}: ${JSON.stringify([off, on].map((o) => [o.short, o.off, o.jolt]))}`;
    for (let t = 56; t < 100; t++) assert.ok(Math.abs(on.said[t] - on.slid[t + 24]) < 0.12, `${say} guess at ${t}`);
    assert.ok(on.short < off.short * 0.85, say); assert.ok(on.off < off.off * 0.85, say); assert.ok(on.jolt < 150, say);
  }
});

/* a rider going straight down into a tuck in two thirds of a second: how far the elbows stand out from the board on the way, m, added up over the ticks */
const wide = (speed, style = {}, extra = {}) => { const body = createPose(style), m = { j: new Float32Array(51) }; let sum = 0, most = 0; for (let t = -60; t < 60; t++) { const deep = Math.min(1, Math.max(0, t / 40)); body(m, { stance: 1, speed, deep, low: deep * 0.95, push: 0, state: 0, ...extra }, DT, 0); if (t >= 0) { const e = Math.max(Math.abs(at(m, J.ELBN)[2]), Math.abs(at(m, J.ELBT)[2])); sum += e / 60; most = Math.max(most, e); } } return { sum, most, slim: body.want.slim }; };
test('wind against balance: the faster he goes the closer the arms come in on the way down, and trouble brings them out again', () => {
  const slow = wide(3), fast = wide(13), never = wide(13, { slip: 0 }); assert.ok(fast.most < 0.33 && fast.most < slow.most - 0.03 && fast.sum < never.sum - 0.03, JSON.stringify({ slow, fast, never }));
  const settle = (o) => { const body = createPose(), m = { j: new Float32Array(51) }; for (let t = 0; t < 120; t++) body(m, { stance: 1, speed: 11, deep: 0.5, push: 0, state: 0, ...o }, DT, 0); return body.want.slim; }; assert.ok(settle({ push: 0.5, risk: 1 }) < settle({}) - 0.2);
});

test('in a glove-down slide on the heels the back arm stays by the body, and goes out when the slide is hard to hold', () => {
  const reach = (risk) => { const body = createPose(), m = { j: new Float32Array(51) }; for (let t = 0; t < 150; t++) body(m, { stance: 1, speed: 11, deep: 1, low: 0.95, push: 0.6 * Math.min(1, t / 30), state: 2, risk, slide: 1.1 * Math.min(1, t / 40) }, DT, 1.1 * Math.min(1, t / 40)); const h = [at(m, J.HANDN), at(m, J.HANDT)]; assert.ok(h[0][1] < 0.1 && h[1][1] > 0.25, `hands ${h}`); return Math.hypot(...h[1].map((v, i) => v - at(m, J.CHEST)[i])); };
  const easy = reach(0), hard = reach(1); assert.ok(hard > easy + 0.06, `${easy} ${hard}`);
});

test('a grab in a squat slide: the hand named holds its place on the board, the other one is not under the road, the weight is held, no joint far past its limit', () => {
  const ramp = (t, a, n, x, y) => x + (y - x) * Math.min(1, Math.max(0, (t - a) / n)), HEEL = 1, TOE = -1, OK = { 10: [HEEL, TOE], 11: [HEEL, TOE], 12: [HEEL, TOE], 13: [HEEL, TOE], 14: [HEEL] }; // a stalefish on the toes: the back arm would have to go round behind a leg he is leaning away from
  for (const stance of [1, -1]) for (const id in GRABS) for (const edge of OK[id]) for (const low of [78, 100]) {
    const s = createSlider(course, { slick: 0.4 }), pose = createPose(), m = { j: new Float32Array(51) }, p = {}, g = GRABS[id]; s.place(0, 0, 0, 13.4); let was = null;
    for (let t = 0; t < 215; t++) {
      s.step({ steer: Math.round(stance * edge * ramp(t, 45, 14, 0, 118)), thr: Math.round(t < 160 ? ramp(t, 8, 18, 0, low) : ramp(t, 160, 25, low, 0)), btn: t >= 50 ? 4 : 0 }, null); s.show(p); p.stance = stance; p.grab = t > 62 && t < 150 ? +id : 0; pose(m, p, DT, p.slide);
      const say = `${g.name}, stance ${stance} edge ${edge} low ${low} tick ${t}`; if (was && t > 5) for (let i = 0; i < 51; i++) assert.ok(Math.abs(m.j[i] - was[i]) < 0.13, `${say}: joint ${(i / 3) | 0} jumps`); was = Float32Array.from(m.j);
      if (t < 115 || t > 148) continue; const on = at(m, g.hand ? J.HANDT : J.HANDN), off = at(m, g.hand ? J.HANDN : J.HANDT);
      assert.ok(Math.hypot(on[0] - g.at[0], on[1] - DECK - g.at[1], on[2] + stance * g.at[2]) < 0.05, `${say}: hand at ${on}`); assert.ok(off[1] > 0.02, `${say}: other hand under the road`);
      assert.ok(Math.abs(pose.facts.com[2] - Math.tan(pose.facts.tilt) * (pose.facts.com[1] - DECK)) < 0.13, `${say}: weight`); for (const [k, v] of Object.entries(strain(m.j, stance))) assert.ok(v < 6, `${say}: ${k} ${v}`);
    }
  }
});

test('getting low on the heels the back heel stays on the board, rolling and sliding, glove down too; in a straight tuck and on the toes it comes up', () => {
  const LB = 8, lift = (stance, way, deep, slide, speed = 11) => { const body = createPose(), m = { j: new Float32Array(51) }; for (let t = 0; t < 200; t++) { const k = Math.min(1, t / 60), a = way * stance; body(m, { stance, speed, deep: deep * k, low: deep * k * 0.95, push: a * k, state: slide ? 2 : 0, slide: Math.sign(a) * slide * k }, DT, Math.sign(a) * slide * k); } return body.at[LB]; }; // way: + the heels
  for (const stance of [1, -1]) {
    for (const slide of [0, 1.05]) for (const deep of [0.25, 0.5, 0.75, 1]) for (const way of [0.25, 0.4, 0.6]) { const h = lift(stance, way, deep, slide); assert.ok(h < (way < 0.3 && !slide ? 0.05 : 0.03), `stance ${stance} slide ${slide} height ${deep} lean ${way}: heel up ${h}`); }
    assert.ok(lift(stance, 0.15, 1, 1.05, 1.5) < 0.03, 'nearly stopped, glove down'); assert.ok(lift(stance, 0, 1, 0) > 0.08, 'straight tuck'); assert.ok(lift(stance, -0.4, 0.75, 0) > 0.08, 'toeside');
  }
});

test('the hand on the side of the lean goes down, front on the heels and back on the toes, and never both; no flipping when he is nearly upright', () => {
  let seed = 7; const rnd = () => (((seed = (Math.imul(seed, 1103515245) + 12345) | 0) >>> 8) & 65535) / 65536; let low = 0, wrong = 0, both = 0, swaps = 0;
  for (let n = 0; n < 24; n++) {
    let x = 0, y = 0, aim = [0, 0, 0.1, 0.1], slides = false, until = 0, last = -1, when = -99;
    ride({ stance: n & 1 ? 1 : -1, fakie: !!(n & 2), v: 6 + rnd() * 9, ticks: 700, f: (t) => {
      if (t >= until) { until = t + 15 + rnd() * 70; aim = [rnd() < 0.2 ? 0 : (rnd() < 0.5 ? -1 : 1) * (0.3 + rnd() * 0.7), rnd() < 0.6 ? 0.55 + rnd() * 0.5 : rnd() * 1.2 - 0.3, 0.04 + rnd() * 0.25, 0.04 + rnd() * 0.15]; slides = rnd() < 0.45; }
      x += (aim[0] - x) * aim[2]; y += (aim[1] - y) * aim[3]; return { steer: Math.round(x * 127), thr: Math.round(Math.min(0.8, y) * 127), btn: slides && Math.abs(x) > 0.3 ? 4 : 0 };
    } }, (t, { m, p }) => {
      if (t < 20) return; const h = [at(m, J.HANDN)[1] < 0.16, at(m, J.HANDT)[1] < 0.16], toes = p.push * -p.stance, lead = p.fakie ? 1 : 0; if (h[0] && h[1]) both++;
      for (const k of [0, 1]) if (h[k]) { low++; const front = (k ^ lead) === 0; if (Math.abs(toes) > 0.03 && front === toes > 0) wrong++; if (last >= 0 && last !== k && t - when < 12) swaps++; last = k; when = t; }
    });
  }
  assert.ok(low > 1500, `${low}`); assert.equal(both, 0); assert.ok(wrong < low * 0.01, `${wrong} of ${low}`); assert.ok(swaps <= 3, `${swaps} swaps`);
  const wiggle = createPose(), m = { j: new Float32Array(51) }, seen = new Set(); for (let t = 0; t < 400; t++) { wiggle(m, { stance: 1, speed: 11, deep: 1, low: 0.95, push: 0.03 * Math.sin(t / 5), state: 2, slide: 1.05 * Math.min(1, t / 40) }, DT, 1.05 * Math.min(1, t / 40)); for (const i of [J.HANDN, J.HANDT]) if (at(m, i)[1] < 0.1) seen.add(i); } assert.ok(seen.size <= 1);
});

/* George, 2026-12-26: every height between a tuck and standing has to be there to hold, in the middle of a lean too */
test('the body follows the thumb all the way from standing to a tuck, upright, leaning and sliding, down and back up', () => {
  const W = 440, H = 800, TOP = H * 0.7, N = 11;
  for (const out of [0, 45, -45, 65, -65, 90, -90]) for (const way of [1, -1]) {
    const th = newThumb(); th.size(W, H, TOP, 1); const s = createSlider(course), pose = createPose(), m = { j: new Float32Array(51) }, p = {}, y0 = th.view.home.y, v = 9, legs = []; s.opt.weigh = 1; s.place(0, 0, 0, v); let t = 0, x = W / 2, y = y0; th.down(1, x, y, 0);
    const tick = () => { t += 1000 / 60; s.step(th.read(t), null); const k = 1 + (v / Math.max(1, s.s.speed) - 1) * 0.1; s.s.vx *= k; s.s.vz *= k; s.show(p); p.stance = 1; pose(m, p, DT, p.slide); }, go = (x1, y1, n) => { const a = x, b = y; for (let i = 1; i <= n; i++) { x = a + (x1 - a) * i / n; y = b + (y1 - b) * i / n; th.move(1, x, y, t + 8); tick(); } };
    go(x + out, y, 30); for (let i = 0; i < N; i++) { const d = -45 + 22 * (way > 0 ? i : N - 1 - i); go(x, y0 - d, 24); for (let k = 0; k < 50; k++) tick(); const h = at(m, J.HIPS); legs.push(Math.hypot(h[1] - DECK - 0.075, h[2])); }
    if (way < 0) legs.reverse(); const all = legs[0] - legs[N - 1], say = `${out} px out, ${way > 0 ? 'down' : 'up'}: ${legs.map((l) => l.toFixed(2))}`; assert.ok(all > 0.33, say);
    let still = 0; for (let i = 1; i < N; i++) { const d = (legs[i - 1] - legs[i]) / all; assert.ok(d > -0.03 && d < 0.32, say); if (d < 0.03) still++; } assert.ok(still <= 1, say); // of ten equal steps of the thumb hardly one may go unseen, and none may do a third of the way by itself
  }
});

test('arms balance like a tightrope walker’s pole: both out in a stand-up slide, the free one in a grab, and they swing against a balance that is going', () => {
  const go = (way, deep, grab, astray, stance = 1) => { const body = createPose(), m = { j: new Float32Array(51) }, a = way * stance; for (let t = 0; t < 160; t++) { const k = Math.min(1, t / 40), off = t > 145 ? astray * stance : 0; body(m, { stance, speed: 11, deep: deep * k, low: deep * k * 0.95, push: a * 0.6 * k, state: 2, slide: Math.sign(a) * k, grab: t > 50 ? grab : 0, astray: off, risk: Math.abs(off) * 2 }, DT, Math.sign(a) * k); } const out = (h) => { const d = [0, 1, 2].map((i) => m.j[h * 3 + i] - m.j[J.CHEST * 3 + i]); return { far: Math.hypot(...d), side: Math.hypot(d[0], d[2]), up: m.j[h * 3 + 1], d }; }; return { j: m.j, hands: [out(J.HANDN), out(J.HANDT)] }; };
  for (const stance of [1, -1]) for (const way of [1, -1]) {
    const tall = go(way, 0, 0, 0, stance); for (const h of tall.hands) assert.ok(h.side > 0.45 && h.up > 0.6, `standing, stance ${stance} way ${way}: ${JSON.stringify(tall.hands)}`);
    for (const id in GRABS) { if (id === '14' && way < 0) continue; for (const deep of [0, 1]) { const g = GRABS[id], q = go(way, deep, +id, 0, stance), free = q.hands[1 - g.hand], on = at({ j: q.j }, g.hand ? J.HANDT : J.HANDN), say = `${g.name}, stance ${stance} way ${way} deep ${deep}`; assert.ok(free.far > 0.42 && free.up > 0.3, `${say}: free hand ${JSON.stringify(free)}`); if (deep) assert.ok(Math.hypot(on[0] - g.at[0], on[1] - DECK - g.at[1], on[2] + stance * g.at[2]) < 0.06, say); else assert.ok(on[1] < 0.6, `${say}: reaching, ${on}`); } }
    for (const [deep, grab, side] of [[0, 0, 0], [0, 0, 1], [1, 11, 1]]) { const a = go(way, deep, grab, 0.25, stance).hands[side], b = go(way, deep, grab, -0.25, stance).hands[side]; assert.ok(Math.hypot(...a.d.map((q, i) => q - b.d[i])) > 0.15, `swings with the balance, stance ${stance} way ${way} deep ${deep} hand ${side}: ${a.d} ${b.d}`); }
  }
});

test('a pause, drawn without time going by, does not stop his body for good, pushing, on a hill or in a slide', () => {
  const input = (t) => { const w = t % 400; return w < 100 ? { steer: 0, thr: 76, btn: w % 50 < 18 ? 16 : 0 } : w < 200 ? { steer: 60, thr: 100, btn: 0 } : w < 260 ? { steer: 110, thr: 60, btn: 4 } : { steer: 0, thr: w < 320 ? 110 : -60, btn: 0 }; };
  const go = (every) => { const r = createRider(course), pose = createPose(), m = { j: new Float32Array(51) }, p = {}, hips = []; r.place(0, 0, 0, 0);
    for (let t = 0; t < 900; t++) { r.step(input(t)); r.show(p); p.stance = 1; pose(m, p, DT, p.slide || 0); if (t < 450 && t % every === 0) for (let k = 0; k < 3; k++) pose(m, p, 0, p.slide || 0); if (t > 500) { hips.push(at(m, J.HIPS)[1]); assert.ok(Number.isFinite(pose.facts.cost), `tick ${t}`); } } return Math.max(...hips) - Math.min(...hips); };
  const free = go(1e9); for (const every of [1, 7, 60]) assert.ok(Math.abs(go(every) - free) < 0.02, `every ${every}: ${go(every)} for ${free}`);
});
