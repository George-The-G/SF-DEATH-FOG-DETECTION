// The thumb in a slide of the realistic skater (thumb.js follow, SKATING.md "Control during a slide"): real thumb paths on the real body. x is px from where the thumb steers, ms from the swipe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createBody } from '../../site/v3/game/skater/player2.js';
import { createThumb } from '../../site/v3/game/ui/thumb.js';

const DEG = 180 / Math.PI, G = 0.08, ny = 1 / Math.hypot(1, G), DT = 1000 / 60, GO = 500, MID = 195;
const hill = { minute: 0, surface: (x, z, a, b, o) => Object.assign(o, { y: -x * G, nx: G * ny, ny, nz: 0, wet: 0, onRoad: true, edge: 0, node: 0 }), collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: () => null };
const along = (path, t) => { let a = [0, 0]; for (const b of path) { if (t < b[0]) return a[1] + (b[1] - a[1]) * Math.max(0, (t - a[0]) / (b[0] - a[0])); a = b; } return a[1]; };
/** y: 650 hand down, 790 standing. up: when the thumb lifts. other: px a second thumb moves, [x, y]. Every tick: the time, how far round he is (0 regular, 180 backwards), whether his hand is on the road, what the thumb asked. */
function ride(path, { y = 650, v = 13, st = 1, d = 1, board = 'freeride', up = Infinity, until = 4000, other = null } = {}) {
  const b = createBody(hill, 'skater'), th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1, follow: true }), out = []; let run = 0, lost = false, lifted = false;
  b.setPreset(board); b.s.skill = 0.55; b.s.stance = th.stance = st; b.place(0, 0, 0, v); th.size(390, 844, 590, 1); th.down(1, MID, 700, 0);
  for (let k = 1; k * DT < GO + until; k++) {
    const T = k * DT, t = T - GO; if (t < up) th.move(1, MID + d * along(path, t), 700 + (y - 700) * Math.min(1, T / 350), T); else if (!lifted) { lifted = true; th.up(1, T); }
    if (other) { if (k === 9) th.down(2, MID - d * 115, 530, T); else if (k > 9) { const q = Math.min(1, Math.max(0, (t - 400) / 150)); th.move(2, MID - d * 115 + other[0] * q, 530 + other[1] * q, T); } }
    const s = b.sim.s; th.feel(b.s.state === 1, b.s.state === 2, s.round || 0, s.slide || 0); const i = th.read(T), intent = th.intent(T, b.s.speed); b.step({ ...i, intent }, {});
    const r = b.sim.bio.s; run = b.s.speed > 4 && Math.max(Math.abs(r.tipLat), Math.abs(r.tipLon)) > 1 ? run + 1 : 0; if (run > 12) lost = true;
    out.push({ t, a: Math.abs((s.fakie ? 180 : 0) + s.slide * d * DEG), slip: s.slide * d * DEG, hand: r.gloveLoad > 5, turn: (intent.turn ?? 0) * d, lost });
  }
  return out;
}
const WAYS = [1, -1].flatMap((st) => [1, -1].flatMap((d) => [11, 15].map((v) => ({ st, d, v })))), said = (o) => JSON.stringify(o), at = (r, t) => r.find((q) => q.t >= t).a, top = (r, a = 0, b = Infinity) => Math.max(...r.filter((q) => q.t >= a && q.t <= b).map((q) => q.a)), end = (r) => r[r.length - 1];

test('a swipe that stays out is a check, and small twitches as it starts change little', () => {
  for (const y of [650, 790]) for (const X of [90, 120, 140]) for (const o of WAYS) {
    const still = ride([[110, X]], { ...o, y, until: 1600 }), a = at(still, 1400); assert.ok(a > 35 && top(still) < 95 && !end(still).lost, `${X} px, ${y}, ${said(o)}: ${a.toFixed(0)} degrees, at most ${top(still).toFixed(0)}`);
    for (const e of [16, -16]) { const r = ride([[110, X], [150, X], [220, X + e]], { ...o, y, until: 1600 }), b = at(r, 1400); assert.ok(Math.abs(b - a) < 15 && top(r) < 95, `${X} px and a twitch of ${e}, ${y}, ${said(o)}: ${a.toFixed(0)} became ${b.toFixed(0)}`); }
  }
});

test('in a slide the thumb opens and closes the angle', () => {
  for (const y of [650, 790]) for (const o of WAYS) {
    const held = at(ride([[100, 90]], { ...o, y, until: 1900 }), 1700), out = ride([[100, 90], [700, 90], [900, 125]], { ...o, y, until: 1900 }), back = ride([[100, 90], [700, 90], [900, 55]], { ...o, y, until: 1900 });
    assert.ok(at(out, 1700) > held + 4 && top(out) < 100, `out, ${y}, ${said(o)}: ${held.toFixed(0)} to ${at(out, 1700).toFixed(0)}`); assert.ok(at(back, 1700) < held - 8, `back, ${y}, ${said(o)}: ${held.toFixed(0)} to ${at(back, 1700).toFixed(0)}`);
  }
});

test('a pendulum: round to backwards, ridden there with the hand down, and home to regular', () => {
  for (const o of WAYS) for (const [name, path] of [['in two moves', [[100, 90], [600, 90], [950, 182], [2400, 182], [2800, 60], [3100, 0]]], ['in one sweep', [[250, 182], [2400, 182], [2800, 40], [3100, 0]]]]) {
    const r = ride(path, o), rode = r.filter((q) => q.t > 1800 && q.t < 2400); assert.ok(rode.every((q) => q.a > 150), `${name}, ${said(o)}: backwards, at least ${Math.min(...rode.map((q) => q.a)).toFixed(0)}`);
    assert.ok(rode.filter((q) => q.hand).length > rode.length * 0.7, `${name}, ${said(o)}: hand on the road`); assert.ok(end(r).a < 30 && !end(r).lost, `${name}, ${said(o)}: ends at ${end(r).a.toFixed(0)}`);
  }
});

test('lifted while he rides backwards, he stays in switch', () => {
  for (const o of WAYS) { const r = ride([[100, 90], [600, 90], [950, 182]], { ...o, up: 1600, until: 3400 }); assert.ok(end(r).a > 150 && !end(r).lost, `${said(o)}: ${end(r).a.toFixed(0)}`); }
});

test('no grab turns the board round', () => { // each grab's bits (HOLD) were read as the U that asks for a 180
  for (const other of [[0, 0], [0, -60], [0, 60], [50, 0], [-50, 0]]) for (const y of [650, 790]) for (const o of WAYS) { const r = ride([[110, 105]], { ...o, y, other, until: 2000 }); assert.ok(top(r) < 95, `other thumb ${other}, ${y}, ${said(o)}: ${top(r).toFixed(0)}`); }
});

test('without follow nothing turns by the thumb, as for the other skater', () => {
  const th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }); th.size(390, 844, 590, 1); th.down(1, MID, 700, 0); let slid = 0;
  for (let k = 1; k < 90; k++) { const T = k * DT; th.move(1, MID + along([[110, 100], [600, 100], [900, 170]], T - 300), 700, T); th.feel(false, T > 400, 0); th.read(T); slid += !!th.view.sliding; assert.ok(!('turn' in th.intent(T, 12))); }
  assert.ok(slid > 20);
});

test('a swipe out of a carve to the other side is a check', () => { // the pre-carve: only what the thumb goes beyond the middle is the sweep
  for (const a of [50, 70, 100]) for (const X of [100, 120]) for (const y of [650, 790]) for (const o of WAYS) { const r = ride([[-300, 0], [0, -a], [120, X]], { ...o, y, until: 1600 }); assert.ok(top(r) < 95 && at(r, 1000) > 30, `${a} px, then ${X}, ${y}, ${said(o)}: ${top(r).toFixed(0)}`); }
});

test('slides linked side to side stay checks and do swing over', () => { // the next one went on round to backwards: it was read with the last one's middle, aim and angle
  let over = 0, slid = 0, n = 0; for (const X of [100, 120]) for (const y of [650, 790]) for (const o of WAYS) for (const ms of [130, 200]) {
    const path = [[100, X]]; for (let i = 1, t = 100; i < 4; i++) path.push([t += 650, i % 2 ? X : -X], [t += ms, i % 2 ? -X : X]);
    const r = ride(path, { ...o, y, until: 3300 }); n++; if (top(r) > 100) over++; if (Math.min(...r.filter((q) => q.t > 900).map((q) => q.slip)) < -20) slid++;
  }
  assert.ok(over <= 0.1 * n && slid >= 0.7 * n, `${over} of ${n} go past square, ${slid} slide to the other side`);
});
