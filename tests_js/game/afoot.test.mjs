/** The new skater off his board (site/v3/game/skater/rider.js "on foot", render/onfoot.js): walking, running, turning where he stands, getting back on, and the controls for it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCourse } from '../../spikes/active_rider/course.js';
import { createRider, MOVE, FOOT, AFOOT, RIDER } from '../../site/v3/game/skater/rider.js';
import { createBody } from '../../site/v3/game/skater/player.js';
import { createPose } from '../../site/v3/game/render/pose.js';
import { createWalk, stepWalk } from '../../site/v3/game/render/walk.js';
import { createOnFoot, onFootFree } from '../../site/v3/game/render/onfoot.js';
import { HOLDS } from '../../site/v3/game/render/moves.js';
import { J } from '../../site/v3/game/render/rig.js';
import { strain } from '../../site/v3/game/render/human.js';
import { createThumb, THUMB } from '../../site/v3/game/ui/thumb.js';
import { AFOOT as SENT, aimOnFoot } from '../../site/v3/game/ui/input.js';
import { EV } from '../../site/v3/game/core/const.js';

const flat = createCourse({ bumps: [], halfW: 400, grade: 0 }), at = (steer, thr, btn = 0) => ({ steer, thr, btn }), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function go(plan, { v = 0, stance = 1, fakie = false, each = null, course = flat } = {}) { const r = createRider(course), p = {}; r.opt.stance = stance; r.place(0, 0, 0, v); if (fakie) { r.s.fakie = true; r.s.psi = Math.PI; } let t = 0; for (const [n, i] of plan) for (let k = 0; k < n; k++) { r.step(i); r.show(p); each?.(t++, r, p); } return { r, p }; }

test('the button takes him off the board and back on, once a press; a little thumb walks, all of it runs', () => {
  const off = [1, at(0, 0, AFOOT)]; let { r, p } = go([[60, at(0, 0)], off, [60, at(0, 0)]], {}); assert.equal(r.m.move, MOVE.WALK); assert.equal(p.move, 'walk'); assert.equal(r.s.speed, 0);
  r = go([off, [200, at(0, 60)]]).r; assert.ok(r.s.speed > 0.8 && r.s.speed <= RIDER.walk, `${r.s.speed}`); r = go([off, [200, at(0, 127)]]).r; assert.ok(Math.abs(r.s.speed - RIDER.jog) < 0.05); r = go([off, [200, at(0, -127)]]).r; assert.ok(r.s.x < -1 && r.s.speed <= RIDER.backwards + 0.01);
  r = go([[40, at(0, 0, AFOOT)]]).r; assert.equal(r.m.move, MOVE.WALK, 'held down is one press'); ({ r, p } = go([off, [60, at(0, 0)], off, [60, at(0, 0)]])); assert.equal(r.m.move, MOVE.RIDE); assert.equal(r.m.foot, FOOT.REST); assert.equal(p.move, undefined);
});

test('he turns where he stands, both ways, and stays on the spot', () => {
  for (const d of [1, -1]) { const { r } = go([[1, at(0, 0, AFOOT)], [30, at(d * 127, 0)]]); assert.ok(r.s.h * d > 1.5, `${r.s.h}`); assert.equal(Math.hypot(r.s.x, r.s.z), 0); }
});

test('off while rolling he runs it out; faster than he can run the button does nothing; a running start rolls on', () => {
  let { r } = go([[1, at(0, 0, AFOOT)], [6, at(0, 0)]], { v: 5 }); assert.equal(r.m.move, MOVE.WALK); assert.ok(r.s.speed > 3.5); r = go([[1, at(0, 0, AFOOT)], [6, at(0, 0)]], { v: 9 }).r; assert.equal(r.m.move, MOVE.RIDE);
  r = go([[1, at(0, 0, AFOOT)], [150, at(0, 127)], [1, at(0, 127, AFOOT)], [40, at(0, 0)]]).r; assert.equal(r.m.move, MOVE.RIDE); assert.equal(r.m.foot, FOOT.ON); assert.ok(r.s.speed > 4.5);
});

test('he keeps going the way he went when he gets off switch, and is back in his own stance', () => {
  let was = 0; const { r } = go([[1, at(0, 0, AFOOT)], [90, at(0, 60)]], { v: 3, fakie: true, each: (t, r) => { assert.ok(r.s.x >= was); was = r.s.x; } }); assert.equal(r.s.fakie, false); assert.ok(Math.abs(wrap(r.s.psi - r.s.h)) < 1e-9);
});

test('uphill he is slower, but gets up; saved half way it goes on the same; a house stops him without a fall', () => {
  const hill = (grade, wall = 1e9) => ({ surface: (x, z, hx, hz, o) => Object.assign(o, { y: 500 + grade * x, nx: -grade, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, node: -1 }), collide: (x, z, r, o) => Object.assign(o, { x: Math.min(x, wall - r), z, nx: -1, nz: 0, hits: x > wall - r ? 1 : 0, wedged: false }), nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0 }) });
  const run = (g, wall, ticks = 240) => { const b = createBody(hill(g, wall)), ev = []; b.place(0, 0, 0, 0); for (let t = 0; t < ticks; t++) b.step(at(0, 127, t === 5 ? AFOOT : 0), {}, (e) => ev.push(e)); return { b, ev }; };
  const level = run(0).b.s.x, up = run(0.25).b.s.x; assert.ok(up > 8 && up < level * 0.8, `${up} ${level}`); const w = run(0, 6); assert.ok(w.b.s.x < 6 && w.b.s.x > 5); assert.deepEqual(w.ev, [], 'no horn, no fall, no wall hit');
  const a = run(0.1, 1e9, 100).b, c = createBody(hill(0.1)); c.load(a.save()); for (let t = 0; t < 120; t++) { const i = at(t % 50, 90, t === 60 ? AFOOT : 0); a.step(i, {}, () => {}); c.step(i, {}, () => {}); } assert.equal(a.hash(), c.hash());
});

test('a car that hits him hard knocks him over, a slow one only pushes', () => {
  const world = { surface: (x, z, hx, hz, o) => Object.assign(o, { y: 500, nx: 0, ny: 1, nz: 0, onRoad: true, edge: 0, s: x, lat: z, halfW: 500, tx: 1, tz: 0, node: -1 }), collide: (x, z, r, o) => Object.assign(o, { x, z, nx: 0, nz: 0, hits: 0, wedged: false }), nearestRoad: (x) => ({ x, z: 0, tx: 1, tz: 0 }) };
  for (const v of [2, 9]) { const b = createBody(world), ev = []; b.place(0, 0, 0, 0); b.s.safeT = 0; let x = 12; for (let t = 0; t < 420; t++) { x -= v / 60; b.step(at(0, 0, t === 5 ? AFOOT : 0), { cars: { n: 1, id: [3], x: [x], z: [0], h: [Math.PI], speed: [v], halfL: [2.3], halfW: [0.95] } }, (e) => ev.push(e)); if (ev.length) break; } assert.ok(ev.includes(EV.CAR_HIT)); assert.equal(b.rider.m.move, v > 4 ? MOVE.FALL : MOVE.WALK); }
});

test('drawn: a foot on the ground stays where it is, both hang together, and no joint bends too far, getting off, walking, running and turning', () => {
  for (const stance of [1, -1]) for (const fakie of [false, true]) {
    const w = createWalk(), pose = createPose(), m = { j: new Float32Array(51) }, o = createOnFoot(), dt = 1 / 60, spot = [null, null]; let n = 0, slid = 0, bad = 0, lead = 0, was = null, jump = 0, how = '';
    go([[1, at(0, 0, AFOOT)], [120, at(0, 70)], [120, at(0, 127)], [40, at(127, 127)], [40, at(-127, 127)], [60, at(0, 0)], [70, at(127, 0)]], { v: 2, stance, fakie, each: (t, r, p) => {
      const L = p.fakie ? -1 : 1; if (lead && L !== lead) { w.foot.reverse(); w.phase = (w.phase + 0.5) % 1; spot.fill(null); } lead = L; p.yaw = r.s.psi;
      stepWalk(w, p, dt, { road: () => 0, scale: 1, stance: stance * L, quick: 3.5, start: (i) => { const y = ((i ? 82 : 45) * Math.PI) / 180; return [(i ? -0.26 : 0.26) * L, 0, 0.115, Math.atan2(-stance * Math.sin(y), L * Math.cos(y))]; } }); p.free = onFootFree(o, p, w, 1, HOLDS.arm, dt); pose(m, p, dt, 0);
      if (t < 30) return; for (let i = 0; i < 2; i++) { const f = w.foot[i], k = J.TOEN + (p.fakie ? 1 - i : i), c = Math.cos(r.s.psi), s = Math.sin(r.s.psi), x = w.x + c * m.j[k * 3] - s * m.j[k * 3 + 2], z = w.z + s * m.j[k * 3] + c * m.j[k * 3 + 2]; if (f.down && Math.abs(wrap(w.h - r.s.h)) < 0.01) { if (spot[i] && spot[i][2] === f.x) { n++; slid = Math.max(slid, Math.hypot(x - spot[i][0], z - spot[i][1])); } spot[i] = [x, z, f.x]; } else spot[i] = null; }
      const q = [J.HEAD * 3, J.HANDN * 3, J.HANDT * 3].map((i) => m.j[i + 1]); if (was) for (let i = 0; i < 3; i++) jump = Math.max(jump, Math.abs(q[i] - was[i])); was = q; for (const [name, d] of Object.entries(strain(m.j, stance))) if (d > bad) { bad = d; how = `${name} at ${t}`; } } });
    assert.ok(n > 60 && slid < 0.03, `${stance} ${fakie}: a foot slid ${slid} m in ${n}`); assert.ok(jump < 0.09, `${stance} ${fakie}: jumped ${jump}`); assert.ok(bad < 10, `${stance} ${fakie}: strained ${bad} ${how}`);
  }
});

test('on foot the thumb is a plain stick wherever it comes down, and nothing it does pushes, pops or slides', () => {
  assert.equal(SENT, AFOOT); const u = Object.assign(createThumb({ hook: true, rise: true }), { letGo: true, steady: true, travel: 1 }); u.size(390, 844, 590); u.foot = true;
  u.down(1, 100, 400, 0); assert.deepEqual(u.read(16), at(0, 0)); u.move(1, 100, 400 - THUMB.walkPx, 32); assert.deepEqual(u.read(33), at(0, 127)); u.move(1, 100 + THUMB.walkPx, 400, 48); let i = u.read(49); assert.ok(i.steer > 120 && Math.abs(i.thr) < 40 && i.btn === 0, 'round to the side it is still all the way out'); u.move(1, 104, 404, 52); u.move(1, 300, 700, 60); u.up(1, 64); for (let t = 65; t < 400; t += 16) assert.deepEqual(u.read(t), at(0, 0));
  u.foot = false; u.down(2, 195, 700, 1000); u.move(2, 195, 640, 1100); assert.ok(u.read(1110).thr > 0);
});

test('off the board in the middle of a pivot: the board stops swinging, he walks, and back on it he rolls straight', () => {
  const off = [1, at(0, 0, AFOOT)];
  for (const way of [1, -1]) for (const fakie of [false, true]) {
    const to = [40, at(way * 127, -80)], o = { v: 2, fakie }, m = { j: new Float32Array(51) }, pose = createPose(), before = go([[10, at(0, 0)], to], o).r; assert.equal(before.m.move, MOVE.PIVOT); assert.ok(before.s.swing && before.m.th > 0.2);
    const { r } = go([[10, at(0, 0)], to, off], o); assert.equal(r.m.move, MOVE.WALK); for (const [k, v] of [['swing', r.s.swing], ['turn', r.s.r], ['nose', r.m.th], ['pivot', r.m.pivot]]) assert.equal(v, 0, k);
    const h = go([[10, at(0, 0)], to, off, [60, at(0, 127)], off, [40, at(0, 0)]], o).r, on = go([[10, at(0, 0)], to, off, [60, at(0, 127)], off, [120, at(0, 0)]], o).r;
    assert.equal(on.m.move, MOVE.RIDE); assert.equal(on.s.swing, 0); assert.ok(on.s.speed > 2); assert.ok(Math.abs(wrap(on.s.h - h.s.h)) < 0.02, `${on.s.h - h.s.h}`);
    let was = null, jump = 0; go([[10, at(0, 0)], to, off, [60, at(0, 0)]], { ...o, each: (t, q, p) => { pose(m, p, 1 / 60, 0); const y = [J.HEAD, J.HANDN, J.HANDT].map((i) => m.j[i * 3 + 1]); if (was && t > 48) for (let i = 0; i < 3; i++) jump = Math.max(jump, Math.abs(y[i] - was[i])); was = y; } }); assert.ok(jump < 0.09, `jumped ${jump}`);
  }
});

test('no number of the skater is named twice: the second would quietly replace the first', () => {
  const text = readFileSync(new URL('../../site/v3/game/skater/rider.js', import.meta.url), 'utf8'), own = text.slice(text.indexOf('export const RIDER = {'), text.indexOf('\n};', text.indexOf('export const RIDER = {'))).replace(/\/\/.*/g, '');
  const names = [...own.matchAll(/(\w+): /g)].map((q) => q[1]); assert.ok(names.length > 40); assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), []);
});

/* the thumb, the camera of render/camera.js on foot (it comes round behind him) and the rider, as in the game */
function run(thumb, ticks) { const r = createRider(flat); r.place(0, 0, 0, 0); r.step(at(0, 0, AFOOT)); r.step(at(0, 0)); const said = []; let view = 0; for (let t = 0; t < ticks; t++) { r.step(aimOnFoot(thumb(t), r.s.h, view)); const off = wrap(r.s.h - view); view += Math.sin(off) * 1.3 / 60; said.push({ h: r.s.h, v: r.s.speed, view, x: r.s.x, z: r.s.z }); } return said; }

test('running, he goes where the thumb points without slowing down for it: a swerve, a corner, right round', () => {
  const up = (t) => t < 90; for (const d of [1, -1]) {
    const swerve = run((t) => (up(t) ? at(0, 127) : at(d * 90, 90)), 130), from = swerve[89]; assert.ok(from.v > 5); assert.ok(d * swerve[105].h > 0.6, `${swerve[105].h}`); assert.ok(Math.min(...swerve.slice(90).map((q) => q.v)) > 4.2);
    const corner = run((t) => (up(t) ? at(0, 127) : at(d * 127, 0)), 150); assert.ok(d * corner[120].h > 1.4, `${corner[120].h}`); assert.ok(Math.min(...corner.slice(90).map((q) => q.v)) > 3.4); assert.ok(corner[149].v > 5);
    const round = run((t) => (up(t) ? at(0, 127) : at(d * 8, -127)), 170); const end = Math.abs(wrap(round[140].h)); assert.ok(end > 2.4, `${end}`); assert.ok(Math.min(...round.slice(90).map((q) => q.v)) > 2.5);
  }
});

test('straight ahead he runs straight and does not weave, the view late or not; a little thumb to a side only turns him where he stands', () => {
  const s = run((t) => at(t < 60 ? 127 : 0, t < 60 ? 0 : 127), 300); let turns = 0; for (let t = 100; t < 299; t++) if ((s[t + 1].h - s[t].h) * (s[t].h - s[t - 1].h) < -1e-9) turns++; assert.ok(turns <= 2, `${turns}`); assert.ok(Math.abs(s[299].h - s[240].h) < 0.03);
  const r = run(() => at(30, 0), 60); assert.ok(r[59].h > 1.2); assert.equal(Math.hypot(r[59].x, r[59].z), 0); assert.deepEqual(aimOnFoot(at(4, 3), 0, 1), at(0, 0));
});
