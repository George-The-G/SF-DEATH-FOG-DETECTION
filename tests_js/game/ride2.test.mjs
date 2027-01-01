// The moves of rider.js on the realistic skater (ride2.js, player2.js): pushing, tricks, walking, and saves in the middle of them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody, dress } from '../../site/v3/game/skater/player2.js';
import { LEG, legPush } from '../../site/v3/game/skater/ride2.js';
import { MOVE, FOOT, SWING } from '../../site/v3/game/skater/rider.js';
import { createPose } from '../../site/v3/game/render/pose.js';
import { J } from '../../site/v3/game/render/rig.js';
import { BTN, EV } from '../../site/v3/game/core/const.js';

/** A straight road along +X, 16 m wide. grade: minus is downhill. */
function road(grade = 0) {
  const n = 1 / Math.hypot(1, grade);
  return {
    minute: 0,
    surface: (x, z, dx, dz, o) => Object.assign(o, { y: 500 + x * grade, nx: -grade * n, ny: n, nz: 0, wet: 0, onRoad: Math.abs(z) < 8, edge: 0, node: 0, lat: z, halfW: 8, tx: 1, tz: 0 }),
    collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }),
    nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0, edge: 0 }),
  };
}
/** Rides `ticks` ticks with `hand(k)` as [steer, thr, btn]; `look(body, k)` after each. Returns the events. */
function ride(body, ticks, hand, look = () => {}) {
  const events = [];
  for (let k = 0; k < ticks; k++) { const [steer, thr, btn] = hand(k); body.step({ steer, thr, btn }, {}, (type, a, b) => events.push({ type, a, b, k })); look(body, k); }
  return events;
}
// GRAB on the ground is the push
const push = (hard, every = 1e9) => (k) => (k % every < 10 ? [0, Math.round(127 * hard), BTN.GRAB] : [0, 0, 0]);
/** Crouches, pops, and flicks with `steer` just after leaving the ground. */
const trick = (steer, flick) => (k) => (k < 20 ? [0, 100, BTN.JUMP] : k < 22 ? [0, 127, 0] : [flick && k === 24 ? steer : 0, 0, flick && k === 24 ? BTN.TRICK : 0]);

test('a push takes a foot off the deck, puts it on the road and back, and he rolls faster', () => {
  const body = createBody(road()); body.place(0, 0, 0, 3);
  let off = 0; const road1 = []; // how far ahead the foot is while it is down on the road, 0.12 m under the deck
  ride(body, 90, push(0.8), ({ s: { free } }) => { off = Math.max(off, free.off); if (free.feet[1][1] < -0.11) road1.push(free.feet[1][0]); });
  assert.ok(off > 0.95, `foot off ${off}`); assert.ok(road1.length > 5 && road1[0] - road1.at(-1) > 0.4, `on the road from ${road1[0]} to ${road1.at(-1)}`);
  assert.ok(body.s.free.off < 0.05, 'the foot is back on the deck'); assert.ok(body.s.speed > 3.3, `speed ${body.s.speed}`);
});

test('pushes get him going from a standstill, on the flat and up a hill', () => {
  for (const [grade, least] of [[0, 4], [0.1, 1.5]]) { const body = createBody(road(grade)); body.place(0, 0, 0, 0); ride(body, 480, push(0.8, 60)); assert.ok(body.s.speed > least && body.s.speed < LEG.top, `grade ${grade}: ${body.s.speed}`); }
});

test('a leg shoves less the faster the road goes by, never harder than the shoe grips', () => {
  for (const hard of [0, 0.5, 1]) {
    let last = Infinity; for (let v = 0; v <= LEG.top; v += 0.5) { const a = legPush(hard, v, 0.3, 75, 1); assert.ok(a <= last && a >= 0); last = a; } assert.equal(legPush(hard, LEG.top, 0.3, 75, 1), 0);
    assert.ok(legPush(hard, 0, 9, 75, 50) <= LEG.shoe * (LEG.share[0] + (LEG.share[1] - LEG.share[0]) * hard) * 9.81 + 1e-9);
  }
});

test('ollie, kickflip, heelflip and shove-it leave the road, land, and are different tricks', () => {
  const names = new Set();
  for (const [name, hand] of Object.entries({ ollie: trick(0, false), kickflip: trick(0, true), heelflip: trick(-127, true), shuvit: trick(127, true) })) {
    const body = createBody(road(-0.04)); body.place(0, 0, 0, 7); let high = 0; const seen = ride(body, 120, hand, (b) => { high = Math.max(high, b.s.air); });
    assert.ok(high > 0.35, `${name}: ${high} m`); assert.ok(seen.some((e) => e.type === EV.LAND), name); assert.ok(!seen.some((e) => e.type === EV.BAIL), name);
    const landed = seen.find((e) => e.type === EV.TRICK); assert.ok(landed, name); names.add(landed.a); assert.ok(body.s.speed > 6, `${name}: ${body.s.speed}`);
  }
  assert.equal(names.size, 4);
});

test('he steps off, walks, and rides on', () => {
  const body = createBody(road()), both = BTN.HORN | BTN.HOLD; body.place(0, 0, 0, 0);
  ride(body, 150, (k) => [0, k > 30 ? 100 : 0, k === 1 ? both : 0]); assert.equal(body.rider.m.move, MOVE.WALK); assert.ok(body.s.x > 1, `walked ${body.s.x} m`);
  ride(body, 150, (k) => [0, 0, k === 1 ? both : 0]); assert.equal(body.rider.m.move, MOVE.RIDE);
});

test('a save in the middle of any move goes on exactly as the ride did', () => {
  const world = road(-0.06), hands = { push: push(0.8, 60), kickflip: trick(0, true), spin: (k) => (k > 26 && k < 60 ? [127, 0, 0] : trick(0, false)(k)), manual: (k) => [0, k < 3 ? -100 : 0, k === 1 ? BTN.TRICK : 0] };
  for (const [name, hand] of Object.entries(hands)) for (let at = 5; at < 120; at += 13) {
    const a = createBody(world), b = createBody(world); a.place(0, 0, 0, 5); ride(a, at, hand); b.place(3, 1, 1, 2); b.load(a.save());
    const on = (k) => hand(k + at); ride(a, 60, on); ride(b, 60, on); assert.deepEqual([...b.save()], [...a.save()], `${name}, saved at ${at}`);
  }
});

test('a slide swipe during a push or an ollie waits until his feet and the wheels are down, if the thumb stays out there', () => {
  const swipe = (steer, quick) => ({ leanTarget: steer, heightTarget: 0.5, foreAftTarget: 0.15, twistTarget: 0, gloveIntent: 0, grabIntent: 0, kickUrgency: quick ? 0.9 : 0, push: 0, footBrake: 0 });
  for (const [name, start, from] of [['push', push(0.6), 12], ['ollie', trick(0, false), 30]]) for (const side of [1, -1]) for (const held of [true, false]) {
    const body = createBody(road(-0.05)); body.place(0, 0, 0, 7); let slid = 0, busy = false;
    for (let k = 0; k < 170; k++) {
      const on = k >= from && k < (held ? 150 : from + 12), [steer, thr, btn] = on ? [90 * side, 0, BTN.SLIDE] : k < from ? start(k) : [0, 0, 0];
      body.step({ steer, thr, btn, intent: k < from ? undefined : swipe(on ? 0.75 * side : 0, k < from + 8) }, {}); if (k === from) busy = !!(body.rider.m.foot || body.rider.m.move); if (body.s.on) slid = Math.max(slid, body.s.slide * side);
    }
    assert.ok(busy, name); assert.ok(held ? slid > 0.3 : slid < 0.22, `${name}, side ${side}, ${held ? 'held' : 'let go'}: ${slid} rad`);
  }});

test('in the air his arms come out to steady him, drop at the landing and settle, both stances alike', () => {
  const tops = [];
  for (const stance of [1, -1]) {
    const body = createBody(road()), pose = createPose(), mem = { j: new Float32Array(51) }, up = []; body.s.stance = stance; body.place(0, 0, 0, 7);
    ride(body, 170, trick(0, false), (b, k) => { pose(mem, b.s, 1 / 60, b.s.slide); const j = mem.j, at = (n) => j[n * 3 + 1]; up[k] = Math.max(at(J.HANDN) - at(J.SHN), at(J.HANDT) - at(J.SHT)); for (const v of j) assert.ok(Number.isFinite(v)); });
    const top = Math.max(...up.slice(25, 75)); assert.ok(top > -0.25, `hands ${top} m from shoulder height`); assert.ok(up[19] < top - 0.1 && up[169] < top - 0.1, `before ${up[19]}, after ${up[169]}`); assert.ok(pose.flight.w < 0.01); tops.push(top);
  }
  assert.ok(Math.abs(tops[0] - tops[1]) < 0.03, tops.join());
});

test('a foot that is out behind him when he pops comes onto the board without a jump', () => {
  for (const at of [16, 24, 32, 40]) {
    const body = createBody(road()), hand = (k) => (k >= at && k < at + 6 ? [0, 100, BTN.JUMP] : push(0.8)(k)); body.place(0, 0, 0, 4); let was = null, most = 0;
    ride(body, 90, hand, (b) => { const now = b.s.free.feet.map(([x, u, t, , , w], i) => [x * w + (i ? -0.26 : 0.26) * (1 - w), u * w, t * w]); if (was) now.forEach((f, i) => { most = Math.max(most, Math.hypot(f[0] - was[i][0], f[1] - was[i][1], f[2] - was[i][2])); }); was = now; });
    assert.ok(most < 0.34, `pop at ${at}: ${most.toFixed(2)} m in one tick`);
  }
});

test('the page draws him from his figure: the arms in the air and the foot coming home are in there too', () => {
  const body = createBody(road()), page = {}, mem = { j: new Float32Array(51) }, hand = (k) => (k >= 24 && k < 30 ? [0, 100, BTN.JUMP] : push(0.8)(k)); body.place(0, 0, 0, 4); let was = null, most = 0, arms = 0, flew = false;
  ride(body, 90, hand, (b) => {
    Object.assign(page, b.s); page.figure = Float32Array.from(b.s.figure); dress(page); page.ownBody(mem, page, 1 / 60, page.slide); arms = Math.max(arms, page.ownBody.flight.w); flew ||= b.s.air > 0;
    const now = page.free.feet.map(([x, u, t, , , w], i) => [x * w + (i ? -0.26 : 0.26) * (1 - w), u * w, t * w]); if (was) now.forEach((f, i) => { most = Math.max(most, Math.hypot(f[0] - was[i][0], f[1] - was[i][1], f[2] - was[i][2])); }); was = now;
  });
  assert.ok(flew); assert.ok(arms > 0.8, `arms ${arms}`); assert.ok(most < 0.34, `${most.toFixed(2)} m in one tick`);
});

test('pushing takes him nearly up to the top push speed he is set to, and never past it', () => {
  for (const mph of [10, 20, 30]) { const top = mph * 0.44704, body = createBody(road()); body.s.pushTop = top; body.place(0, 0, 0, 0); let most = 0; ride(body, 1500, push(0.8, 45), (b) => { most = Math.max(most, b.s.speed); }); assert.ok(most < top + 0.05 && most > top * 0.85, `${mph} mph: ${most / 0.44704}`); }
});

test('bent far forward and to the side at once, his back keeps its length, so a hand on the road cannot run away', () => {
  const body = createBody(road()), pose = createPose(), mem = { j: new Float32Array(51) }; body.place(0, 0, 0, 4); ride(body, 5, () => [0, 0, 0], (b) => pose(mem, b.s, 1 / 60, b.s.slide));
  const back = () => Math.hypot(...[0, 1, 2].map((n) => pose.joints[J.CHEST * 3 + n] - pose.joints[J.HIPS * 3 + n])), straight = back();
  for (const side of [0.5, -0.5]) { pose.at[5] = 1.45; pose.at[6] = side; pose(mem, body.s, 1e-6, 0); /* 5 and 6: how far the back is bent forward and to the side */ assert.ok(Math.abs(back() - straight) < 0.005, `${back()} m, standing ${straight} m`); }
});

test('from one kick to the next the leg swings forward first and that gives a little more; the first kick from a standstill has none, and his hips stay calm', () => {
  const go = (v, hand, ticks) => { // ahead: how far forward the foot is off the road; swing: the most of it in each kick
    const body = createBody(road()), page = {}, mem = { j: new Float32Array(51) }, pose = createPose(), kicks = []; body.place(0, 0, 0, v); let hip = null, jerk = 0, foot = 0;
    ride(body, ticks, hand, (b) => { const m = b.rider.m; if (m.foot !== foot) { if (m.foot === FOOT.REACH) kicks.push({ ahead: -9, wind: m.wind }); if (m.foot === FOOT.DOWN) kicks.at(-1).lands = m.fx; foot = m.foot; } if (foot === FOOT.REACH) kicks.at(-1).ahead = Math.max(kicks.at(-1).ahead, m.fx);
      Object.assign(page, b.s); dress(page); pose(mem, page, 1 / 60, 0); const at = [...mem.j.slice(J.HIPS * 3, J.HIPS * 3 + 3)]; if (hip) jerk = Math.max(jerk, Math.hypot(...at.map((x, n) => x - hip[n])) * 60); hip = at; });
    return { kicks, jerk, speed: body.s.speed };
  };
  for (const every of [45, 70]) { const { kicks, jerk } = go(0, push(0.8, every), 400), said = JSON.stringify([kicks, jerk]);
    assert.equal(kicks[0].wind, 0, said); assert.ok(kicks[0].ahead < 0.25, said); assert.ok(kicks.length > 4, said); for (const k of kicks.slice(2)) assert.ok(k.ahead > 0.4 && k.ahead < 0.55, said); for (const k of kicks) if (k.lands !== undefined) assert.ok(Math.abs(k.lands - kicks[0].lands) < 0.01, said);
    assert.ok(jerk < 4, `hips ${jerk} m/s`); } // they fell a quarter of a metre in one tick when a kick began with the leg still behind him
  const first = go(5, push(0.8), 40).kicks[0], again = go(5, push(0.8, 60), 100).kicks[1]; assert.ok(first.wind < again.wind * 0.5, JSON.stringify([first, again]));
  for (const hard of [0, 0.5, 1]) { const a = legPush(hard, 4, 0.2, 75, 1), b = legPush(hard, 4, 0.2, 75, 1, LEG.top, 1); assert.ok(b > a && b < a * 1.6, `${a} ${b}`); } // the whole of it, which is gone after 0.12 s
  assert.ok((1 + LEG.stamp) * LEG.share[1] <= 1.3, 'no more weight on the foot than in a brisk step');
  const with1 = go(0, push(0.6, 60), 400).speed, was = [SWING.from[0], SWING.from[1]]; SWING.from[0] = 98; SWING.from[1] = 99; try { const without = go(0, push(0.6, 60), 400).speed; assert.ok(with1 > without * 1.01 && with1 < without * 1.1, `${with1} ${without}`); } finally { [SWING.from[0], SWING.from[1]] = was; }
});

test('a thumb that wants something else does not wait for the swing of the leg', () => {
  const down = (hurry, flat) => { // ticks until the foot of the second kick is on the road, with the thumb held to the side from then on
    const body = createBody(road()), was = [...SWING.from]; if (flat) SWING.from = [98, 99]; let at = null; body.place(0, 0, 0, 5);
    try { ride(body, 110, (k) => (k >= 62 && hurry ? [70, 0, 0] : k >= 60 && k < 62 || k < 10 ? [0, 100, BTN.GRAB] : [0, 0, 0]), (b, k) => { if (k > 60 && at === null && b.rider.m.foot === FOOT.DOWN) at = k - 60; }); } finally { SWING.from = was; } return at; };
  const calm = down(false), quick = down(true), plain = down(true, true), said = `calm ${calm}, quick ${quick}, without a swing ${plain}`; assert.ok(quick <= plain + 2 && calm >= quick + 6, said);
});

test('kicking as quickly as he can, the swing costs him nothing: he is as far and as fast as without it', () => {
  const go = (flat) => { const was = [...SWING.from]; if (flat) SWING.from = [98, 99]; const body = createBody(road()); body.place(0, 0, 0, 0); let at2 = 0; try { ride(body, 240, push(0.8, 30), (b, k) => { if (k === 119) at2 = b.s.speed; }); } finally { SWING.from = was; } return [at2, body.s.speed, body.s.x]; };
  const a = go(false), b = go(true), said = JSON.stringify([a, b]); assert.ok(a[0] > b[0] * 0.98 && a[1] > b[1] && a[2] > b[2] * 0.98, said);
});
