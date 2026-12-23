// Skating, drifting and vehicle physics on made-up streets and on the Potrero route's real slope: node --test tests_js/game/sim.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createBody, STATE, BTN, TUNE } from '../../site/v3/game/sim/rider.js';
import { createScore } from '../../site/v3/game/sim/score.js';
import { TRICKS, T } from '../../site/v3/game/sim/tricks.js';
import { RULES } from '../../site/v3/game/core/const.js';
import { rng } from '../../site/v3/game/core/rng.js';

const DEG = 180 / Math.PI, NOBTN = { steer: 0, thr: 0, btn: 0 };

// @sec: made-up worlds
/** Endless plane falling toward +x by `grade`; walls: list of { x } (solid beyond x) ; bumps: height added at (x, z). */
function plane({ grade = 0, wet = 0, halfW = 500, wallX = Infinity, height = null, water = false } = {}) {
  return {
    minute: 0,
    surface(x, z, hx, hz, o) {
      const f = (X) => (height ? height(X, z) : 100 - grade * X), y = f(x), g = -(f(x + 0.1) - f(x - 0.1)) / 0.2, l = Math.sqrt(1 + g * g);
      const flip = hx < 0 ? -1 : 1;
      return Object.assign(o, { y: water && Math.abs(z) > halfW ? -1 : y, nx: g / l, ny: 1 / l, nz: 0, onRoad: Math.abs(z) <= halfW, edge: 0, s: x, lat: z * flip, halfW, tx: flip, tz: 0, grade: -g * flip, node: -1, wet });
    },
    collide(x, z, r, o) {
      o.x = x; o.z = z; o.nx = 0; o.nz = 0; o.hits = 0; o.wedged = false;
      if (x > wallX - r) { o.x = wallX - r; o.nx = -1; o.hits = 1; }
      return o;
    },
    nearestRoad(x) { return { x, z: 0, tx: 1, tz: 0, edge: 0, s: x }; },
  };
}

/** The Potrero run from routes.json as one street, with real slopes, a 4 cm step at every 7 m, and buildings 9 m from the centre line. */
function potrero(wet = 0) {
  const P = JSON.parse(fs.readFileSync(new URL('../../site/v3/data/routes.json', import.meta.url), 'utf8')).routes[0].poly, halfW = 6;
  const near = (x, z) => {
    let b = null, bd = Infinity;
    for (let i = 0; i + 1 < P.length; i++) {
      const [ax, ay, az] = P[i], [bx, by, bz] = P[i + 1], ux = bx - ax, uz = bz - az, L2 = ux * ux + uz * uz;
      if (L2 < 1e-6) continue;
      const t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / L2)), px = ax + t * ux, pz = az + t * uz, d = (x - px) ** 2 + (z - pz) ** 2;
      if (d < bd) { const L = Math.sqrt(L2); bd = d; b = { i, t, px, pz, y: ay + t * (by - ay), g: (by - ay) / L, tx: ux / L, tz: uz / L, L }; }
    }
    b.d = Math.sqrt(bd); return b;
  };
  return {
    P, near, minute: 0,
    surface(x, z, hx, hz, o) {
      const b = near(x, z), f = b.tx * hx + b.tz * hz < 0 ? -1 : 1, l = Math.sqrt(1 + b.g * b.g), tx = b.tx * f, tz = b.tz * f;
      const step = Math.floor((b.t * b.L) / 7) & 1 ? 0.04 : 0;
      return Object.assign(o, { y: b.y + step, nx: -b.g * b.tx / l, ny: 1 / l, nz: -b.g * b.tz / l, onRoad: b.d <= halfW, edge: 0, s: 0, lat: -(x - b.px) * tz + (z - b.pz) * tx, halfW, tx, tz, grade: b.g * f, node: -1, wet });
    },
    collide(x, z, r, o) {
      const b = near(x, z), over = b.d + r - 9; o.x = x; o.z = z; o.nx = o.nz = 0; o.hits = 0; o.wedged = false;
      if (over > 0) { o.nx = (b.px - x) / b.d; o.nz = (b.pz - z) / b.d; o.x = x + o.nx * over; o.z = z + o.nz * over; o.hits = 1; }
      return o;
    },
    nearestRoad(x, z) { const b = near(x, z); return { x: b.px, z: b.pz, tx: b.tx, tz: b.tz, edge: 0, s: 0 }; },
  };
}

/** Run n ticks; ctl(i, s) gives the input. Returns the events. */
function run(body, n, ctl, env = {}) {
  const ev = [];
  for (let i = 0; i < n; i++) body.step(typeof ctl === 'function' ? ctl(i, body.s) : ctl, { tick: i, wetMinute: 0, cars: null, ...env }, (type, a, b) => ev.push({ i, type, a, b }));
  return ev;
}
const start = (world, speed = 0, kind = 'skater') => { const b = createBody(world, kind); b.place(0, 0, 0, speed); return b; };
const types = (ev) => ev.map((e) => e.type);
const slip = (s) => { let d = s.yaw - Math.atan2(s.vz, s.vx); d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); return d * DEG; };

// @sec: riding
test('pushing on the flat settles at a skating pace, and a hill gives a bomb', () => {
  const flat = start(plane()); run(flat, 1200, { steer: 0, thr: 127, btn: 0 });
  assert.ok(flat.s.speed > 5 && flat.s.speed < 9, 'flat ' + flat.s.speed);
  const hill = start(plane({ grade: 0.12 })); run(hill, 1500, { steer: 0, thr: 127, btn: 0 });
  assert.ok(hill.s.speed > 17 && hill.s.speed < 26, 'hill ' + hill.s.speed);
});
test('a stopped rider stays put on a hill until pushing, and can walk up a very steep one', () => {
  const b = start(plane({ grade: 0.2 })); run(b, 300, NOBTN);
  assert.equal(b.s.x, 0); assert.equal(b.s.state, STATE.STOPPED);
  const up = createBody(plane({ grade: 0.28 })); up.place(0, 0, Math.PI, 0); run(up, 600, { steer: 0, thr: 127, btn: 0 });
  assert.ok(up.s.x < -4, 'climbed ' + -up.s.x);
});
RULES.weather = true; // the wet street's physics stay tested while the game has them switched off
test('with weather switched off a soaked street rides exactly like a dry one', () => {
  const ride = (wet, kind) => { const b = start(plane({ grade: 0.1, wet }), 9, kind); run(b, 400, (i) => ({ steer: i % 90 < 45 ? 100 : -80, thr: i % 200 < 150 ? 60 : -127, btn: i % 120 < 50 ? BTN.SLIDE : 0 })); return b.hash(); };
  RULES.weather = false; try { for (const k of ['skater', 'car', 'bus']) assert.equal(ride(100, k), ride(0, k), k); } finally { RULES.weather = true; }
  assert.notEqual(ride(100, 'skater'), ride(0, 'skater'));
});
test('the brake stops the rider, sooner on a dry street than a wet one', () => {
  const stopX = (wet) => { const b = start(plane({ wet }), 10); b.s.wetness = wet / 100; run(b, 900, { steer: 0, thr: -127, btn: 0 }); assert.equal(b.s.state, STATE.STOPPED); return b.s.x; };
  const dry = stopX(0), wet = stopX(100);
  assert.ok(dry < 17 && wet > dry * 1.4, `${dry} ${wet}`);
});

// @sec: drift
test('drift: 15 degrees within a quarter second, 20 to 55 held for 2 s, both ways alike', () => {
  for (const dir of [1, -1]) {
    const b = start(plane(), 10); run(b, 15, { steer: 127 * dir, thr: 0, btn: BTN.SLIDE });
    assert.equal(b.s.state, STATE.SLIDE); assert.ok(slip(b.s) * dir >= 15, 'entry ' + slip(b.s));
    let lo = 99, hi = 0;
    run(b, 120, (i, s) => { if (i > 25) { const a = slip(s) * dir; lo = Math.min(lo, a); hi = Math.max(hi, a); } return { steer: Math.round(127 * dir * Math.sin(i / 15)), thr: 127, btn: BTN.SLIDE }; });
    assert.ok(lo > 15 && hi < 56 && hi - lo > 10, `${lo}..${hi}`);
  }
});
test('drift: letting go recovers in half a second without snapping the other way', () => {
  const b = start(plane(), 10); run(b, 60, { steer: 127, thr: 0, btn: BTN.SLIDE });
  let min = 99; run(b, 30, (i, s) => { min = Math.min(min, slip(s)); return NOBTN; });
  assert.ok(Math.abs(slip(b.s)) < 5 && min > -5, `${slip(b.s)} ${min}`);
});
test('drift: a 90 degree corner keeps 75% of the speed and turns tighter than a carve', () => {
  const corner = (btn) => {
    const b = start(plane(), 10); let n = 0;
    while (b.s.h < Math.PI / 2 && n < 600) { b.step({ steer: 127, thr: 127, btn: b.s.h < 1.25 ? btn : 0 }, {}); n++; }
    return { v: b.s.speed, r: b.s.x, n };
  };
  const d = corner(BTN.SLIDE), c = corner(0);
  assert.ok(d.v > 7.5, 'exit ' + d.v); assert.ok(d.r < c.r * 0.9, `${d.r} ${c.r}`); assert.ok(d.v > c.v, `${d.v} ${c.v}`);
});
test('drift: pulling back is the speed check, and a wet street lengthens it', () => {
  const dist = (wet) => { const b = start(plane({ wet }), 16); b.s.wetness = wet / 100; run(b, 90, { steer: 60, thr: -127, btn: BTN.SLIDE }); return b.s.speed; };
  assert.ok(dist(0) < 7, 'dry ' + dist(0)); assert.ok(dist(100) > dist(0) + 2);
});
test('drift: charge rises through three levels and pays out as a burst only on release', () => {
  const gain = (hold) => { const b = start(plane({ grade: 0.05 }), 12); run(b, hold, { steer: 84, thr: 127, btn: BTN.SLIDE }); const lvl = b.s.chargeLvl; b.step(NOBTN, {}); const burst = b.s.burst; return [lvl, burst]; };
  const got = [10, 60, 110, 190].map(gain);
  assert.deepEqual(got.map((g) => g[0]), [0, 1, 2, 3]);
  assert.ok(got[0][1] === 0 && got[1][1] > 0 && got[2][1] > got[1][1] && got[3][1] > got[2][1], JSON.stringify(got));
});
test('drift: linked drifts score far more than ollie spam, and tapping the button next to nothing', () => {
  const play = (ctl) => { const b = start(plane({ grade: 0.08 }), 11), sc = createScore(); for (let i = 0; i < 900; i++) { b.step(ctl(i, b.s), {}, sc.on); sc.step(b.s, i); } sc.bank(); return sc.total; };
  const linked = play((i) => { const k = Math.floor(i / 80); return { steer: k & 1 ? -110 : 110, thr: 100, btn: i % 80 < 66 ? BTN.SLIDE : 0 }; });
  const ollies = play((i) => ({ steer: 0, thr: 100, btn: (i % 70 < 25 ? BTN.JUMP : 0) | (i % 70 === 30 ? BTN.TRICK : 0) }));
  const taps = play((i) => ({ steer: i % 20 < 10 ? 127 : -127, thr: 100, btn: i % 10 < 5 ? BTN.SLIDE : 0 }));
  assert.ok(linked > 5 * ollies, `${linked} ${ollies}`); assert.ok(taps * 15 < linked, `${taps} ${linked}`);
});
test('drift: wiggling on the spot earns a small fraction of drifting down a hill', () => {
  const play = (grade, on, gap, thr) => { const b = start(plane({ grade }), 6), sc = createScore(); for (let i = 0; i < 3600; i++) { const k = Math.floor(i / (on + gap)); b.step({ steer: k & 1 ? -127 : 127, thr, btn: i % (on + gap) < on ? BTN.SLIDE : 0 }, {}, sc.on); sc.step(b.s, i); } sc.bank(); return sc.total; };
  const spot = play(0, 45, 6, 127), hill = play(0.1, 60, 18, 127);
  assert.ok(spot * 8 < hill, `${spot} ${hill}`);
});
test('drift: straight down a street by countersteering, without leaving it', () => {
  const b = start(plane({ grade: 0.1, halfW: 5 }), 12); let off = 0;
  run(b, 300, (i, s) => { if (!s.onRoad) off++; return { steer: i < 10 ? 127 : -67, thr: 0, btn: BTN.SLIDE }; });
  assert.equal(off, 0); assert.equal(b.s.state, STATE.SLIDE); assert.ok(b.s.driftPts > 500);
  const z = b.s.z; run(b, 60, { steer: -127, thr: 0, btn: BTN.SLIDE }); assert.ok(b.s.z < z - 0.8 && slip(b.s) > 12, `full countersteer eases back across: ${z} ${b.s.z}`);
});

// @sec: air
test('ollie: holding longer pops higher, and a kickflip lands and scores', () => {
  const peak = (hold) => { const b = start(plane(), 7); let top = 0; run(b, 100, (i, s) => { top = Math.max(top, s.air); return { steer: 0, thr: 0, btn: i < hold ? BTN.JUMP : 0 }; }); return top; };
  assert.ok(peak(2) > 0.3 && peak(30) > peak(2) * 1.8 && peak(30) < 1.2, `${peak(2)} ${peak(30)}`);
  const b = start(plane({ grade: 0.1 }), 8), ev = run(b, 100, (i) => ({ steer: 0, thr: 0, btn: i < 25 ? BTN.JUMP : i === 30 ? BTN.TRICK : 0 }));
  assert.ok(ev.some((e) => e.type === 'trick' && e.a === T.KICKFLIP)); assert.ok(!types(ev).includes('bail'));
});
test('landing in the middle of a late flip is a bail, and the rider gets up again', () => {
  const b = start(plane(), 8), ev = run(b, 260, (i, s) => ({ steer: 0, thr: 127, btn: i < 25 ? BTN.JUMP : s.state === STATE.AIR && s.vAir < -2.5 && !s.trick ? BTN.TRICK : 0 }));
  assert.ok(types(ev).includes('bail')); assert.notEqual(b.s.state, STATE.BAIL);
});
test('a steep street after a flat crossing throws a fast rider and not a slow one', () => {
  const height = (x) => 100 - (x > 30 ? (x - 30) * 0.17 : 0);
  const fast = start(plane({ height }), 15), slow = start(plane({ height }), 4);
  let top = 0; const ev = run(fast, 240, (i, s) => { top = Math.max(top, s.air); return NOBTN; });
  assert.ok(ev.some((e) => e.type === 'jump' && e.b === 1)); assert.ok(top > 0.1 && top < 2, 'air ' + top); assert.ok(!types(ev).includes('bail'));
  assert.ok(!run(slow, 700, { steer: 0, thr: 30, btn: 0 }).some((e) => e.type === 'jump' && e.i < 500 && slow.s.speed < 6));
});
test('steering through a launch does not spin you, and a held drift carries on after it', () => {
  const height = (x) => 100 - (x > 30 ? (x - 30) * 0.17 : 0);
  const a = start(plane({ height }), 16), ev = run(a, 200, { steer: 60, thr: 0, btn: 0 }); assert.ok(!types(ev).includes('bail'));
  const b = start(plane({ height }), 16); let back = false, flew = false;
  const ev2 = run(b, 200, (i, s) => { if (s.state === STATE.AIR) flew = true; if (flew && s.state === STATE.SLIDE) back = true; return { steer: i < 10 ? 127 : -100, thr: 0, btn: BTN.SLIDE }; });
  assert.ok(flew && back); assert.ok(!types(ev2).includes('bail'));
});

test('a push lasts as long as the swipe behind it: the foot stays down, and kicks harder, until the thumb is done', () => {
  const kick = (ticks, f) => { const b = start(plane(), 2); let n = 0, top = 0, last = 0, back = false; run(b, 90, (i, s) => { if (s.kick > 0) n++; if (s.kick > 0 && s.kick < last) back = true; last = s.kick; top = Math.max(top, s.speed); return { steer: 0, thr: i < ticks ? Math.round(f * (i + 1) / ticks) : 0, btn: i < ticks ? BTN.GRAB : 0 }; }); assert.ok(!back, 'the leg never jumps back'); return [n, top - 2]; };
  const [a, va] = kick(5, 10), [b, vb] = kick(14, 55), [c, vc] = kick(28, 100); assert.ok(a < 24 && b > a + 6 && c > b + 14 && c < 62, `${a} ${b} ${c}`); assert.ok(vb > va * 1.6 && vc > vb * 1.3, `${va} ${vb} ${vc}`);
});
test('only a stick pulled right back brakes, and the tuck comes with the last of the crouch', () => {
  const roll = (thr, n = 120) => { const b = start(plane(), 12); run(b, n, { steer: 0, thr, btn: 0 }); return b.s; };
  assert.ok(Math.abs(roll(-62).speed - roll(0).speed) < 0.05); assert.equal(roll(-62).airbrake, 0); assert.ok(roll(-127).speed < roll(0).speed - 2); assert.ok(roll(-127).airbrake > 0.9);
  const t = [40, 65, 85, 100].map((v) => roll(v).tuck); assert.equal(t[0], 0); assert.ok(t[1] < 0.2 && t[2] > 0.4 && t[2] < 0.8 && t[3] > 0.95, String(t));
});
// @sec: crashes and odds and ends
test('walls: a head-on hit is a bail, a glancing one is not, and nobody ends up inside', () => {
  const b = start(plane({ wallX: 20 }), 12), ev = run(b, 200, NOBTN);
  assert.ok(types(ev).includes('bail')); assert.ok(b.s.x <= 20 - TUNE.r + 1e-9);
  const g = createBody(plane({ wallX: 20, halfW: -1 })); g.place(16, 0, 1.3, 10); const e2 = run(g, 200, NOBTN);
  assert.ok(types(e2).includes('wall_hit') && !types(e2).includes('bail'));
});
test('traffic: a fast car knocks the rider down, a close pass scores, a far car does nothing', () => {
  const car = (x, z, speed) => ({ cars: { n: 1, id: [7], x: [x], z: [z], h: [Math.PI], speed: [speed], halfL: [2.2], halfW: [0.9] } });
  const hit = run(start(plane(), 8), 60, NOBTN, car(3, 0, 8)); const h = hit.find((e) => e.type === 'car_hit');
  assert.ok(h && h.b === 7 && types(hit).includes('bail'));
  const miss = run(start(plane(), 10), 60, NOBTN, car(5, 1.7, 5)); assert.equal(miss.filter((e) => e.type === 'trick' && e.a === T.NEAR_MISS).length, 1); assert.ok(!types(miss).includes('car_hit'));
  assert.equal(run(start(plane(), 10), 60, NOBTN, car(5, 6, 5)).filter((e) => e.type === 'trick').length, 0);
});
test('traffic: a car that knocks you down passes over you, and cannot hit you again until you are up, rolling and clear of it', () => {
  const b = start(plane(), 8), cars = { n: 1, id: [7], x: [12], z: [0], h: [Math.PI], speed: [8], halfL: [6], halfW: [1.3] }, ev = [], pos = [];
  for (let i = 0; i < 900; i++) { if (i > 60) cars.x[0] = b.s.x; b.step({ steer: 0, thr: 0, btn: 0 }, { tick: i, wetMinute: 0, cars }, (t) => ev.push(t)); if (b.s.state === STATE.BAIL && b.s.speed < 0.01) pos.push(b.s.x); }
  assert.equal(ev.filter((t) => t === 'car_hit').length, 1); assert.equal(pos[0], pos.at(-1)); assert.equal(b.s.safeT, 1); // a bus parked on top of you: still safe
  const c = createBody(plane()); c.load(b.save()); assert.equal(c.hash(), b.hash());
  cars.x[0] = b.s.x + 60; run(b, 1, NOBTN, { cars }); assert.equal(b.s.safeT, 0);
  cars.x[0] = b.s.x + 5.5; assert.ok(types(run(b, 60, NOBTN, { cars })).includes('car_hit'));
});
test('blocking works only at a standstill and ends when the rider pushes off', () => {
  const b = start(plane(), 5); assert.equal(b.block(1), false);
  b.place(0, 0, 0, 0); assert.equal(b.block(2), true); run(b, 30, NOBTN); assert.equal(b.s.state, STATE.BLOCKING); assert.equal(b.s.gesture, 2);
  run(b, 5, { steer: 0, thr: 127, btn: 0 }); assert.equal(b.s.state, STATE.RIDE); assert.equal(b.s.gesture, 0);
});
test('the bay and the respawn button put the rider back on the street, once per press', () => {
  const b = createBody(plane({ water: true, halfW: 6 })); b.place(0, 9, Math.PI / 2, 9); assert.ok(types(run(b, 240, { steer: 0, thr: 127, btn: 0 })).includes('respawn')); assert.ok(b.s.onRoad);
  assert.equal(types(run(start(plane(), 5), 60, { steer: 0, thr: 0, btn: BTN.RESPAWN })).filter((t) => t === 'respawn').length, 1);
});
test('a skater who falls off the street gets up where they lie and can push on', () => {
  const b = createBody(plane({ halfW: 6, wallX: 12 })); b.place(8, 20, 0.05, 12); let fell = 0, jump = 0, x = 8, z = 20;
  const e = run(b, 600, (i, s) => { jump = Math.max(jump, Math.hypot(s.x - x, s.z - z)); x = s.x; z = s.z; if (s.state === STATE.BAIL) fell = 1; return NOBTN; });
  assert.ok(fell, 'the wall threw them'); assert.equal(b.s.state, STATE.STOPPED); assert.equal(types(e).includes('respawn'), false); assert.ok(jump < 0.4, `moved ${jump} m in one tick`); assert.ok(!b.s.onRoad && Math.abs(b.s.z - 20) < 3);
  b.s.h = Math.PI; run(b, 60, { steer: 0, thr: 127, btn: 0 }); assert.ok(b.s.speed > 1);
});
test('every on event is matched by an off event, through crashes and respawns', () => {
  const b = start(plane({ grade: 0.1, wallX: 200 }), 10), r = rng(5, 5, 0);
  let inp = NOBTN; const ev = run(b, 20000, (i) => { if (i % 13 === 0) inp = { steer: r.int(255) - 127, thr: r.int(255) - 127, btn: r.int(64) & (i % 400 ? 31 : 63) }; return inp; });
  for (const k of ['slide', 'manual', 'boost']) {
    let on = false; for (const e of ev) { if (e.type === k + '_on') { assert.ok(!on, k); on = true; } if (e.type === k + '_off') { assert.ok(on, k); on = false; } }
  }
});
test('car and bus: drive, drift, brake to a stop, reverse, and bounce off walls without passing through', () => {
  for (const [kind, lo, hi, half] of [['car', 20, 36, 2.25], ['bus', 10, 21, 6]]) {
    const b = start(plane(), 0, kind); run(b, 900, { steer: 0, thr: 127, btn: 0 }); assert.ok(b.s.speed > lo && b.s.speed < hi, kind + b.s.speed);
    run(b, 60, { steer: 127, thr: 127, btn: BTN.SLIDE }); assert.equal(b.s.state, STATE.SLIDE); assert.ok(slip(b.s) > 15, kind + slip(b.s));
    run(b, 60, NOBTN); run(b, 420, (i, s) => ({ steer: 0, thr: s.along > 0.4 ? -127 : 0, btn: 0 })); assert.equal(b.s.state, STATE.STOPPED);
    run(b, 200, { steer: 0, thr: -127, btn: 0 }); assert.ok(b.s.along < -2);
    const w = createBody(plane({ wallX: 60 }), kind); w.place(0, 0, 0.3, 14); const ev = run(w, 400, { steer: 0, thr: 127, btn: 0 });
    assert.ok(types(ev).includes('wall_hit')); assert.ok(w.s.x + Math.cos(w.s.yaw) * half < 61, kind + w.s.x);
  }
});

// @sec: whole run and determinism
test('Potrero run: a rider who only pushes gets down the real slope with no bail, launch storm or off-street tick', () => {
  for (const wet of [0, 60]) {
    const w = potrero(wet), b = createBody(w), P = w.P; b.place(P[0][0], P[0][2], Math.atan2(P[1][2] - P[0][2], P[1][0] - P[0][0]), 2);
    let off = 0, n = 0, top = 0; const end = P[P.length - 1], ev = [];
    while (n < 60 * 240 && Math.hypot(b.s.x - end[0], b.s.z - end[2]) > 12) { // look ahead along the route, like a casual player
      const k = w.near(b.s.x + b.s.vx * 0.6, b.s.z + b.s.vz * 0.6), want = Math.atan2(k.pz + k.tz * 6 - b.s.z, k.px + k.tx * 6 - b.s.x); let d = want - b.s.h; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI));
      b.step({ steer: Math.max(-127, Math.min(127, Math.round(d * 160))), thr: b.s.speed > 15 ? -90 : 127, btn: 0 }, { tick: n }, (t, a, c) => ev.push({ i: n, type: t, a, b: c }));
      if (!b.s.onRoad) off++; top = Math.max(top, b.s.speed); n++;
    }
    assert.ok(n < 60 * 150, `${n / 60} s`); assert.ok(wet ? off < 240 : off === 0, `${wet} ${off}`); assert.ok(top > 11); // in the wet, taking the last corner without slowing runs wide
    assert.ok(!types(ev).includes('bail'));
    assert.ok(ev.filter((e) => e.type === 'jump').length <= 8, 'launches ' + ev.filter((e) => e.type === 'jump').length);
  }
});
test('the same inputs give the same hash, a loaded save carries on identically, and nothing turns into NaN', () => {
  for (const kind of ['skater', 'car', 'bus']) {
    const w = plane({ grade: 0.09, wet: 40, height: (x) => 100 - x * 0.05 + 0.6 * Math.sin(x / 11) }), a = start(w, 6, kind), b = start(w, 6, kind), sa = createScore(), sb = createScore(), r = rng(9, 5, 1);
    let saved = null, inp = NOBTN; const log = [];
    for (let i = 0; i < 12000; i++) {
      if (i % 17 === 0) inp = { steer: r.int(255) - 127, thr: r.int(255) - 60 > 127 ? 127 : r.int(188) - 60, btn: r.int(32) };
      log.push(inp); a.step(inp, { tick: i }, sa.on); sa.step(a.s, i); b.step(inp, { tick: i }, sb.on); sb.step(b.s, i);
      if (i % 500 === 0) { assert.equal(a.hash(), b.hash()); assert.equal(sa.hash(), sb.hash()); }
      if (i === 5000) saved = [a.save(), sa.save()];
    }
    const c = createBody(w, kind), sc = createScore(); c.load(saved[0]); sc.load(saved[1]);
    for (let i = 5001; i < 12000; i++) { c.step(log[i], { tick: i }, sc.on); sc.step(c.s, i); }
    assert.equal(c.hash(), a.hash()); assert.equal(sc.hash(), sa.hash());
    for (const v of a.save()) assert.ok(Number.isFinite(v)); assert.ok(kind === 'skater' ? sa.s.lastTrick > 0 : sa.total > 0);
  }
});
test('no banned maths in sim/', () => {
  const dir = new URL('../../site/v3/game/sim/', import.meta.url);
  for (const f of fs.readdirSync(dir)) {
    const src = fs.readFileSync(new URL(f, dir), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    assert.ok(!/Math\.(?!sqrt|abs|min|max|floor|round|imul)\w+|\*\*|Date|performance|document|window|three/.test(src), f);
  }
  for (const t of TRICKS) if (t) assert.ok(t.name && t.kind);
});

test('scoring: circling the same crossings pays each corner once, also after a save, a load and a respawn', () => {
  const at = { node: 0 }, flat = plane(), world = { ...flat, surface: (...a) => Object.assign(flat.surface(...a), { node: at.node }) };
  let b = createBody(world, 'skater'), corners = 0;
  const lap = (node) => { at.node = node; const env = { tick: 0, wetMinute: 0, cars: { n: 0 } }; b.place(0, 0, 0, 9); for (let i = 0; i < 85; i++) b.step({ steer: 127, thr: 127, btn: i < 70 ? BTN.SLIDE : 0 }, env, (t, id) => { if (id === T.CORNER) corners++; }); };
  for (let i = 0; i < 12; i++) lap(i % 3);
  assert.equal(corners, 3);
  const saved = b.save(), c = createBody(world, 'skater'); c.load(saved); assert.equal(c.hash(), b.hash()); b = c;
  lap(1); assert.equal(corners, 3); lap(7); assert.equal(corners, 4);
});
