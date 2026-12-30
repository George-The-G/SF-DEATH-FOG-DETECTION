/* The trial slide controls of spikes/active_rider: a thumb drawn as a path goes through ui/thumb.js and the slidey-wheel board. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { createSlider } from '../../site/v3/game/skater/slide.js';
import { SETUPS } from '../../site/v3/game/skater/setups.js';
import { createRider, MOVE } from '../../site/v3/game/skater/rider.js';
import { BTN } from '../../site/v3/game/core/const.js';
import { createCourse } from '../../spikes/active_rider/course.js';

/** path: [[ms, x, y], ...] on a 390 x 844 screen, straight lines between. Returns what the board did, 13 m/s to begin with. */
export function ride(path, { trial = true, grade = 0.08, ms = 3500 } = {}) {
  const th = createThumb(trial ? { rise: true } : {}), b = createSlider(createCourse({ bumps: [], halfW: 400, grade })), out = { half: 0, thr: [], hooks: 0, kicks: 0, said: [], sit: 9, top: 0 };
  th.size(390, 844, 844 * 0.7, 1); b.place(0, 0, 0, 13); let k = 0, last = null; th.down(1, path[0][1], path[0][2], 0);
  const at = (t) => { while (k < path.length - 2 && t > path[k + 1][0]) k++; const [t0, x0, y0] = path[k], [t1, x1, y1] = path[k + 1], u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0))); return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u]; };
  for (let t = 8; t < ms; t += 8) { const p = at(t); if (!last || p[0] !== last[0] || p[1] !== last[1]) th.move(1, ...p, t); last = p; if (Math.floor(t / 16.667) === Math.floor((t - 8) / 16.667)) continue; const i = th.read(t); if (i.btn & 2) out.hooks++; if (i.btn & 8) out.kicks++; b.step(i, (m) => out.said.push(m.name)); if (b.s.on && t < path[path.length - 1][0] + 400) out.sit = Math.min(out.sit, Math.max(0, b.s.low)); out.half = Math.max(out.half, Math.abs(b.s.turned)); out.top = Math.max(out.top, b.s.top); }
  return out;
}
const OUT = [[200, 190, 700], [330, 285, 700]], START = [0, 190, 700];

test('a swipe held out to the side stays a check, however long', () => { for (const grade of [0.02, 0.08, 0.2]) { const r = ride([START, ...OUT, [3400, 285, 700]], { grade }); assert.equal(r.half, 0); assert.equal(r.hooks, 0); assert.ok(r.top > 0.95 && r.top < 1.25); } });
test('a slow lean held out stays a check too', () => { const lean = [START, [200, 190, 700], [900, 285, 700], [1500, 285, 700]]; assert.equal(ride([...lean, [3400, 285, 700]]).half, 0); });
test('sliding the thumb back slowly only stands the skater up', () => { const r = ride([START, ...OUT, [600, 285, 700], [1200, 285, 735], [3400, 285, 735]]); assert.equal(r.half, 0); assert.ok(r.sit < 0.2); });
test('a wound-up sweep without a hook is a hard check', () => { const r = ride([START, [150, 110, 660], [400, 110, 660], [520, 285, 665], [3400, 285, 665]]); assert.equal(r.half, 0); assert.ok(r.top > 1.05 && r.top < 1.35); });
test('from a full crouch, coming part of the way back while sweeping stands up, and does not spin', () => {
  for (const sweep of [120, 160, 400]) { const end = 700 + sweep, path = [START, [250, 190, 610], [700, 190, 610], [end, 285, 655], [3400, 285, 655]], now = ride(path), today = ride(path, { trial: false });
    assert.ok(now.sit < 0.25, `trial ${now.sit}`); assert.ok(today.sit > 0.45, `today ${today.sit}`); assert.equal(now.half, 0); }
});
test('a flat sweep out of a crouch stays low', () => { const r = ride([START, [250, 190, 640], [700, 190, 640], [860, 285, 646], [3400, 285, 646]]); assert.ok(r.sit > 0.6, `${r.sit}`); });
test('a Board choice keeps the same rules: a held lean is a check, a hook a 180', async () => {
  const { SETUPS } = await import('../../site/v3/game/skater/setups.js');
  for (const board of [SETUPS.kick, SETUPS.race]) for (const v of [9, 13, 18]) for (const hook of [false, true]) {
    const b = createSlider(createCourse({ bumps: [], halfW: 400, grade: 0.08 })); b.opt.board = board; b.place(0, 0, 0, v); let half = 0;
    for (let t = 0; t < 400; t++) { b.step({ steer: Math.round(Math.min(127, Math.max(0, (t - 20) * 13))), thr: 60, btn: (t > 21 ? 4 : 0) | (hook && t >= 80 && t < 88 ? 2 : 0) }); if (b.s.on) half = Math.max(half, Math.abs(b.s.turned)); } // from a dead stop it may roll away backwards, which is no 180
    assert.equal(half, hook ? 1 : 0, `${board.name} ${v} ${hook}`);
  }
});

const plain = (f, n, each, v = 12.5) => { const b = createSlider(createCourse({ bumps: [], halfW: 400, grade: 0.08 })), p = {}; b.place(0, 0, 0, v); for (let t = 0; t < n; t++) { b.step(f(t)); b.show(p); each(t, b.s, p); } };
test('there is no kick on the thumb, and leaning a carve past its grip adds no turn of its own', () => {
  plain((t) => ({ steer: 60, thr: 0, btn: t > 40 && t < 50 ? 8 : 0 }), 120, (t, s) => assert.ok(!s.on));
  let near = -1, off = -1, before = 0, after = 0; plain((t) => ({ steer: Math.round(Math.min(1, t / 50) * 120), thr: 0, btn: 0 }), 120, (t, s, p) => { if (near < 0 && p.near > 0.3) near = t; if (s.on && off < 0) off = t; if (off < 0) before = Math.max(before, s.r); else if (t < off + 8) after = Math.max(after, s.r); });
  assert.ok(near > 0 && off - near >= 6, `felt ${near}, let go ${off}`); assert.ok(after < before + 0.5, `${before} ${after}`);
});
test('a hook makes a quick 180 early in a slide and a long slow one late', () => {
  const go = (at) => { let from = 0, spin = 0, half = 0; plain((t) => ({ steer: t < 30 ? 0 : t < at + 12 ? 105 : 0, thr: 0, btn: t >= at && t < at + 7 ? 2 : t >= 60 && t < at ? 4 : 0 }), 240, (t, s) => { from ||= s.hook ? t : 0; if (from) spin = Math.max(spin, Math.abs(s.r)); half = Math.max(half, s.on ? Math.abs(s.turned) : 0); }, 17); return [half, spin]; };
  const quick = go(95), slow = go(150); assert.equal(quick[0], 1); assert.equal(slow[0], 1); assert.ok(slow[1] < quick[1] - 2, `${slow} ${quick}`);
});

test('standing up out of a crouch never spins, however the thumb comes down: with the sweep, after it, fast or slow, steering all the way, both edges', () => {
  for (const side of [1, -1]) for (const out of [120, 250, 450]) for (const lag of [0, 120, 400, 800]) for (const down of [90, 200, 450]) for (const far of [30, 65]) {
    const X = 195, at = (t) => { const a = Math.min(1, t / out), b = Math.min(1, Math.max(0, (t - lag) / down)), w = t > out + 200 ? 12 * Math.sin((t - out - 200) / 260) : 0; return [700 + t, X + side * (95 * a + w), 620 + far * b]; };
    const path = [[0, X, 700], [250, X, 620], [700, X, 620]]; for (let t = 24; t < 2200; t += 24) path.push(at(t)); const last = path.at(-1); path.push([last[0] + 350, X, 620 + far], [last[0] + 700, X, 620 + far]);
    const r = ride(path, { ms: 3600 }); assert.equal(r.half, 0, JSON.stringify({ side, out, lag, down, far })); assert.equal(r.hooks, 0);
  }
});
test('a J, out and down in one sweep from a crouch, is a stand-up slide', () => { // the shape of a real thumb that got a 180 from the first version of the hook
  const r = ride([[0, 200, 700], [400, 300, 655], [500, 256, 625], [560, 208, 622], [630, 156, 654], [730, 136, 677], [800, 128, 691], [900, 126, 698], [1400, 125, 703], [1500, 137, 680], [2200, 171, 662], [2450, 202, 655]]); assert.equal(r.half, 0); assert.ok(r.top > 0.9);
});
test('straight down at any speed only stands up; straight back in only comes home', () => {
  for (const ms of [60, 120, 300]) for (const px of [20, 45]) { const down = ride([START, ...OUT, [900, 285, 700], [900 + ms, 285, 700 + px], [3400, 285, 700 + px]]); assert.equal(down.half, 0); assert.ok(down.sit < 0.3); assert.equal(ride([START, ...OUT, [900, 285, 700], [900 + ms, 200, 700], [3400, 200, 700]]).half, 0); }
});

const letGoRide = (path, { v = 12, board = null } = {}) => { // path: [ms, x, y] points of one thumb, lifted at the last
  const th = createThumb({ rise: true }), b = createSlider(createCourse({ bumps: [], halfW: 400, grade: 0.08 })); th.letGo = true; b.opt.board = board; th.size(390, 844, 591, 1); b.place(0, 0, 0, v); th.down(1, path[0][1], path[0][2], 0); let half = 0; const end = path.at(-1)[0];
  for (let t = 8; t < end + 1800; t += 8) {
    if (t <= end) { const k = path.findIndex((q) => q[0] >= t), [a, x0, y0] = path[k - 1], [c, x1, y1] = path[k], u = (t - a) / (c - a); if (x0 !== x1 || y0 !== y1) th.move(1, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, t); } else if (t - 8 <= end) th.up(1, t);
    if (Math.floor(t / 16.667) !== Math.floor((t - 8) / 16.667)) { b.step(th.read(t)); if (b.s.on) half = Math.max(half, Math.abs(b.s.turned)); }
  }
  return half;
};
test('lifting the thumb: only the second half of a U sends him round. Out at the side, still or flicked further, back home or in a plain carve it just ends the slide', () => {
  for (const d of [1, -1]) {
    const x = 195 + 85 * d, out = [[0, 195, 690], [200, 195, 690], [320, x, 690], [900, x, 690]];
    assert.equal(letGoRide(out), 0); assert.equal(letGoRide(out.slice(0, 3)), 0); assert.equal(letGoRide([...out, [955, x + 55 * d, 690]]), 0); for (const up of [-1, 1]) assert.equal(letGoRide([...out, [1050, x, 690 + 85 * up]]), 1); assert.equal(letGoRide([...out, [1200, 200, 690]]), 0);
    assert.equal(letGoRide([[0, 195, 690], [200, 195, 690], [600, 195 + 50 * d, 690], [1400, 195 + 50 * d, 690]]), 0);
  }
});
test('no board skips back against a held lean, whatever the trucks, and a held check stays short of square', () => {
  for (const board of [null, SETUPS.kick, SETUPS.race]) for (const [trucks, rebound] of [[0, 1], [0.4, 0.5], [0.4, 0], [1, 1]]) for (const v of [7, 12, 17]) for (const steer of [70, 100, 118, 127]) for (const press of [0, 1]) {
    const b = createSlider(createCourse({ bumps: [], halfW: 900, grade: 0.08 })); b.opt.board = board; b.opt.trucks = trucks; b.opt.rebound = rebound; b.opt.press = b.opt.weigh = b.opt.body = press; b.place(0, 0, 0, v); let back = 0, most = 0;
    for (let t = 0; t < 110; t++) { b.step({ steer: Math.round(Math.min(1, t / 12) * steer), thr: 0, btn: 0 }); if (b.s.speed > 4) back = Math.min(back, b.s.r); most = Math.max(most, Math.abs(b.s.slide)); }
    assert.ok(back > -0.5, `${board?.name} ${trucks} ${v} ${steer} ${back}`); assert.ok(most < 1.25, `${most}`);
  }
});

test('with travel the white line is the top: a full tuck is there wherever the thumb landed, standing tall is at the foot, and how far the deck moves itself is a setting', () => {
  const thumb = (top, free) => { const th = createThumb({ rise: true }); th.letGo = true; th.travel = 1; th.free = free; th.size(390, 844, top, 1); return th; };
  for (const top of [500, 591, 660]) for (const free of [0, 0.4, 1]) for (const y0 of [top + 5, 700, 770, 838]) {
    const th = thumb(top, free), say = `line ${top} free ${free} from ${y0}`; let t = 0, was = null, tuck = null, half = null, low = 1e3; th.down(1, 195, y0, 0);
    const go = (y) => { t += 30; th.move(1, 195, y, t); return th.read(t).thr; };
    for (let y = Math.min(y0, 834); y <= 834; y++) low = Math.min(low, go(y)); for (let y = 834; y > top - 60; y--) { const v = go(y); assert.ok(was === null || was < -40 || (v >= was && v - was <= 12), `${say}: ${was} to ${v} at ${y}`); if (half === null && v >= 38) half = y; if (tuck === null && v >= 101) tuck = y; was = v; }
    assert.ok(low < -25, `${say}: cannot stand tall, ${low}`); assert.ok(tuck !== null && tuck >= top && tuck < top + 16, `${say}: full tuck at ${tuck}`); assert.ok(half - tuck > (free === 1 && y0 < 700 ? 20 : (834 - top) * 0.25), `${say}: half way at ${half}, tuck at ${tuck}`);
  }
  const at = (free, x0, y0) => { const th = thumb(591, free); th.down(1, x0, y0, 0); for (let i = 1; i <= 60; i++) th.move(1, x0 + (215 - x0) * i / 60, y0 + (690 - y0) * i / 60, i * 30); const { steer, thr } = th.read(1900); return [steer, thr]; };
  assert.deepEqual(at(0, 120, 640), at(0, 300, 800)); assert.notDeepEqual(at(1, 120, 640), at(1, 300, 800)); // fixed: a place on the glass is a pose
  { const th = thumb(591, 1); th.down(1, 90, 700, 0); assert.equal(th.read(20).steer, 0); } { const th = thumb(591, 0); th.down(1, 90, 700, 0); assert.ok(th.read(20).steer < -90); }
});
test('with travel, slow is fine and quick is the same swipe as before; a crouch into a stand-up slide never spins', () => {
  const run = (path, travel, up = 0) => { const th = createThumb({ rise: true }), b = createSlider(createCourse({ bumps: [], halfW: 400, grade: 0.08 })), o = { half: 0, slid: 0, steer: 0 }; th.letGo = true; th.travel = travel; th.size(390, 844, 591, 1); b.place(0, 0, 0, 12); let k = 0, done = false; th.down(1, path[0][1], path[0][2], 0);
    for (let t = 8; t < 4200; t += 8) { while (k < path.length - 2 && t > path[k + 1][0]) k++; const [t0, x0, y0] = path[k], [t1, x1, y1] = path[k + 1], u = Math.min(1, (t - t0) / (t1 - t0)); if (!done && up && t > up) { th.up(1, t); done = true; } if (!done && (u < 1)) th.move(1, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, t); if (Math.floor(t / 16.667) === Math.floor((t - 8) / 16.667)) continue; const i = th.read(t); b.step(i); o.steer = Math.max(o.steer, Math.abs(i.steer)); if (b.s.on) { o.slid++; o.half = Math.max(o.half, Math.abs(b.s.turned)); } } return o; };
  const lean = [[0, 195, 690], [200, 195, 690], [900, 255, 690], [3000, 255, 690]]; assert.ok(run(lean, 1).steer < run(lean, 0).steer - 12, 'a slow lean is not finer');
  for (const d of [1, -1]) { const swipe = [[0, 195, 690], [200, 195, 690], [330, 195 + d * 95, 690], [900, 195 + d * 95, 690]]; assert.equal(run(swipe, 1, 900).half, 0); assert.equal(run([...swipe, [1050, 195 + d * 95, 780], [1100, 195 + d * 95, 780]], 1, 1060).half, 1); assert.equal(run([...swipe.slice(0, 3), [3000, 195 + d * 95, 690]], 1).half, 0);
    for (const ms of [120, 250, 500]) { const r = run([[0, 195, 710], [300, 195, 620], [800, 195, 620], [800 + ms, 195 + d * 100, 700], [4000, 195 + d * 100, 705]], 1); assert.equal(r.half, 0, `${d} ${ms}`); assert.ok(r.slid > 20); } }
});

test('touchier at speed: off it changes nothing; on, a fast slide breaks loose with less thumb, runs on further and needs less of a swipe, a slow one is as before, and a 180 is still one 180', () => {
  const course = createCourse({ bumps: [], halfW: 40000, grade: 0.08 });
  const ride = (mph, touchy, f) => { const b = createSlider(course); if (touchy !== null) b.opt.touchy = touchy; b.place(0, 0, 0, mph / 2.237); const o = { top: 0, half: 0, broke: false }; let past = false;
    for (let t = 0; t < 150; t++) { past ||= Math.abs(b.s.slide) > 0.52; const [steer, btn] = f(t, past); b.step({ steer, thr: 20, btn }, null); if (t < 70) o.top = Math.max(o.top, Math.abs(b.s.slide)); o.broke ||= b.s.on; o.half = Math.max(o.half, Math.abs(b.s.turned)); } return { ...o, hash: b.hash() }; };
  const runs = (t, past) => [t < 10 ? 0 : past ? 70 : Math.min(118, (t - 10) * 15), t > 12 ? 4 : 0], swipe = (t) => [t < 10 || t > 17 ? 0 : 80, t >= 10 && t < 18 ? 4 : 0], carve = (a) => (t) => [Math.min(a, t * 4), 0], round = (t) => [t < 20 || t > 70 ? 0 : 118, t >= 25 && t < 70 ? 4 : t === 70 ? 6 : 0];
  for (const f of [runs, swipe, carve(120), round]) { assert.equal(ride(40, 0, f).hash, ride(40, null, f).hash); assert.equal(ride(17, 1, f).broke, ride(17, 0, f).broke); assert.ok(Math.abs(ride(17, 1, f).top - ride(17, 0, f).top) < 0.03); }
  for (const f of [runs, swipe]) assert.ok(ride(40, 1, f).top > ride(40, 0, f).top * 1.15);
  assert.ok(ride(40, 1, carve(105)).broke && !ride(40, 0, carve(105)).broke && !ride(17, 1, carve(105)).broke);
  for (const mph of [20, 45]) assert.equal(ride(mph, 1, round).half, 1, `${mph} mph`);
});

test('weight on the wheels comes from the body speeding up and slowing down, not from how low it is', () => {
  const course = createCourse({ bumps: [], halfW: 40000, grade: 0.08 }), ramp = (t, n, a, b) => a + (b - a) * Math.min(1, Math.max(0, (t - 40) / n));
  const ride = (thr, steer = () => 0, btn = () => 0, weigh = 1) => { const b = createSlider(course), o = { load: [], top: 0, broke: false }; if (weigh !== null) b.opt.weigh = weigh; b.place(0, 0, 0, 11); for (let t = 0; t < 120; t++) { b.step({ steer: steer(t), thr: Math.round(thr(t)), btn: btn(t) }, null); if (t >= 40) { o.load.push(b.s.load); o.top = Math.max(o.top, Math.abs(b.s.slide)); o.broke ||= b.s.on; } } o.hash = b.hash(); return o; };
  const rise = (t) => ramp(t, 12, 90, -25), drop = (t) => ramp(t, 12, -20, 90), max = (o) => Math.max(...o.load), min = (o) => Math.min(...o.load), when = (o, v) => o.load.indexOf(v);
  const up = ride(rise), down = ride(drop); assert.ok(max(up) > 1.4 && min(up) < 0.7 && when(up, max(up)) < when(up, min(up)), 'rising: heavy, then light'); assert.ok(min(down) < 0.5 && max(down) > 1.25 && when(down, min(down)) < when(down, max(down)), 'dropping: light, then heavy');
  for (const thr of [-20, 40, 95]) { const o = ride(() => thr); for (const v of o.load.slice(30)) assert.ok(Math.abs(v - 1) < 0.03, `held at ${thr}: ${v}`); } // no height weighs more than another
  { const o = ride((t) => 40 + 3 * Math.sin(t * 1.7)); assert.ok(max(o) < 1.06 && min(o) > 0.94, 'a trembling thumb'); }
  const swipe = (at) => [(t) => (t >= at && t < at + 8 ? 80 : 0), (t) => (t >= at && t < at + 8 ? 4 : 0)], still = ride(() => 40, ...swipe(46)).top; assert.ok(ride(drop, ...swipe(44)).top > still * 1.3 && ride(rise, ...swipe(60)).top > still * 1.2 && ride(rise, ...swipe(44)).top < still);
  const lean = (t) => Math.min(105, t * 5); assert.ok(!ride(() => 40, lean).broke && ride(drop, lean).broke); // a carve that holds lets go when the weight comes off it
  assert.equal(ride(rise, lean, () => 0, 0).hash, ride(rise, lean, () => 0, null).hash);
});

test('steady: a stroke up or down leaves the lean alone, a slanted one steers, and a height is the same height in a lean', () => {
  const ride = (steady, tilt) => { const th = createThumb({ rise: true }); th.letGo = true; th.travel = 1; th.free = 0; th.steady = steady; th.size(390, 844, 591, 1); let t = 0, x = 195, y = 740; th.down(1, x, y, 0); const go = (x1, y1, ms) => { const x0 = x, y0 = y; for (let i = 8; i <= ms; i += 8) { x = x0 + ((x1 - x0) * i) / ms; y = y0 + ((y1 - y0) * i) / ms; th.move(1, x, y, t += 8); } return th.read(t); };
    go(245, 740, 500); const a = go(245, 740, 200), b = go(245 + 130 * tilt, 610, 450); go(245, 740, 450); go(195, 740, 400); go(195, 740, 200); const c = go(195, 610, 450); return { a, b, c }; };
  const old = ride(false, 0.2), now = ride(true, 0.2), slant = ride(true, 1); assert.ok(old.b.steer - old.a.steer > 25, 'a slightly slanted stroke used to steer'); assert.ok(Math.abs(now.b.steer - now.a.steer) <= 2, `${now.a.steer} ${now.b.steer}`); assert.ok(slant.b.steer > slant.a.steer + 40, 'meant');
  assert.ok(Math.abs(now.b.thr - now.c.thr) <= 3, `leaning ${now.b.thr}, upright ${now.c.thr}`);
});

test('steady: a slide thrown over to the other side leaves the middle of the deck where it was', () => {
  for (const dir of [1, -1]) for (const wait of [250, 700]) {
    const th = Object.assign(createThumb({ rise: true }), { letGo: true, steady: true, travel: 1 }); th.size(390, 844, 591, 1); let t = 0, x = 195, last = null;
    const go = (to, ms) => { const from = x, n = Math.max(1, Math.round(ms * 60 / 1000)); for (let i = 1; i <= n; i++) { t += 1000 / 60; x = from + (to - from) * i / n; th.move(1, x, 740, t); last = th.read(t); } };
    th.down(1, x, 740, 0); const middle = th.view.deck.ox;
    go(195 + dir * 100, 90); assert.ok(last.btn & 4, 'the first swipe slides'); go(x, wait);
    go(195 - dir * 100, 100); assert.ok(last.btn & 4 && last.steer * dir < 0, 'the swipe back slides the other way'); go(x, wait);
    assert.ok(Math.abs(last.steer) > 110, `held out there he stays leaned over: ${last.steer}`);
    go(195, 400); go(195 + dir * 90, 700); // easing home and on, no swipe
    assert.ok(Math.abs(th.view.deck.ox - middle) < 2, `the middle moved ${th.view.deck.ox - middle} px`); assert.ok(last.steer * dir > 60, `leaning that way again: ${last.steer}`);
  }
});

/* George, 2026-12-26: turns tighter than the board can roll */
test('rolling, no board turns in a tighter circle than its trucks allow, and the deck leans over as far as the turn needs', () => {
  const radius = (board, trucks, v, steer, press = 0) => {
    const b = createSlider({ halfW: 1e4, y: () => 0, slope: () => 0 }), p = {}; b.opt.weigh = 1; b.opt.press = press; b.opt.board = board; b.opt.trucks = trucks; b.place(0, 0, 0, v); let least = 1e9, tilt = 0;
    for (let t = 0; t < 90; t++) { const { h, x, z } = b.s; b.step({ steer, thr: 0, btn: 0 }, null); const k = v / b.s.speed; b.s.vx *= k; b.s.vz *= k; b.show(p); const d = Math.abs(Math.atan2(Math.sin(b.s.h - h), Math.cos(b.s.h - h))); if (t > 30) { least = Math.min(least, Math.hypot(b.s.x - x, b.s.z - z) / d); tilt = p.tilt; } } return { least, tilt };
  };
  for (const [board, base, turn] of [[null, 0.7, 2], [SETUPS.kick, SETUPS.kick.base, 1.93], [SETUPS.race, SETUPS.race.base, 1.79]]) for (const trucks of [0, 0.4, 1]) for (const v of [1, 2, 3, 4]) for (const steer of [108, -108]) for (const press of [0, 1]) {
    const { least, tilt } = radius(board, trucks, v, steer, press), needs = Math.asin(base / (least * turn)), say = `trucks ${trucks}, ${v} m/s: ${least.toFixed(2)} m, tilt ${tilt.toFixed(2)}, needs ${needs.toFixed(2)}`;
    assert.ok(needs < (23 * Math.PI) / 180, say); assert.ok(tilt * steer > 0 && Math.abs(Math.abs(tilt) - needs) < 0.07, say);
  }
  assert.ok(radius(null, 1, 3, 108).least > radius(null, 0, 3, 108).least * 1.5, 'tight trucks turn wider');
  assert.ok(radius(null, 0.3, 10, 100).least > 8, 'fast, it is the grip that decides');
});

test('a person’s strength: single slides and steering come out as before, no throw is quicker than muscles, and a slide straight into the opposite one waits for the weight', () => {
  const road = createCourse({ bumps: [], halfW: 1e6, grade: 0.06 }), up = (t, from, n) => Math.min(1, Math.max(0, (t - from) / n));
  const go = (body, v, f, ticks) => { const b = createSlider(road), o = { rows: [], quickest: 0, past: 0 }; let was = 0, run = 0; b.opt.weigh = 1; b.opt.body = body; b.place(0, 0, 0, v); for (let t = 0; t < ticks; t++) { const [steer, thr, btn] = f(t); b.step({ steer: Math.round(steer), thr, btn }, null); const s = b.s; o.rows.push({ a: s.slide, push: s.push, lat: s.lat }); o.quickest = Math.max(o.quickest, Math.abs(s.r - was) * 60); was = s.r; run = s.risk > 2 ? run + 1 : 0; o.past = Math.max(o.past, run); } o.b = b; return o; };
  const top = (o, d = 1) => Math.max(...o.rows.map((q) => q.a * d));
  for (const v of [8, 12, 17]) for (const d of [1, -1]) for (const thr of [0, 60]) { const f = (t) => [d * up(t, 10, 8) * 100, thr, t > 11 ? 4 : 0], a = go(0, v, f, 110), b = go(1, v, f, 110), say = `${v} ${d} ${thr}`; assert.ok(Math.abs(top(a, d) - top(b, d)) < 0.06, `${say}: ${top(a, d)} ${top(b, d)}`); assert.ok(b.quickest < 80 && a.quickest > 110, `${say}: ${b.quickest}`); assert.equal(b.past, 0, say); }
  for (const v of [5, 10, 18]) { const f = (t) => [t < 60 ? up(t, 5, 10) * 85 : 85 - 170 * up(t, 60, 12), 20, 0], a = go(0, v, f, 130), b = go(1, v, f, 130); a.rows.forEach((q, i) => assert.ok(Math.abs(q.lat - b.rows[i].lat) < 1.6, `${v} m/s, tick ${i}: ${q.lat} ${b.rows[i].lat}`)); }
  const over = (t) => [t < 50 ? -up(t, 10, 7) * 110 : -110 + 220 * up(t, 50, 12), 0, t > 12 && t < 50 || t > 68 ? 4 : 0], late = (o) => o.rows.findIndex((q, i) => i > 50 && q.a > 0.6);
  { const a = go(0, 14, over, 160), b = go(1, 14, over, 160); assert.ok(late(a) > 0 && late(b) > late(a) + 3 && late(b) < late(a) + 30, `${late(a)} ${late(b)}`); for (let t = 50; t < 70; t++) assert.ok(Math.abs(a.rows[t].a - b.rows[t].a) < 0.06, 'he starts at once: the board comes home as soon as without a limit'); assert.equal(b.past, 0); }
  for (const v of [10, 12, 14]) { const slow = [0.5, 0.75, 1, 1.5, 2].map((k) => late(go(k, v, over, 160))); slow.forEach((t, i) => assert.ok(t > 0 && (!i || t <= slow[i - 1] + 2), `stronger is never slower: ${v} m/s, ${slow}`)); assert.ok(slow[0] > slow[4] + 1, `${v} m/s: ${slow}`); for (const k of [0.5, 2]) assert.ok(go(k, v, over, 160).past < 8, 'strong or weak, it does not throw him'); }
  { const a = go(1, 14, over, 64).b, c = createSlider(road); c.opt.weigh = c.opt.body = 1; c.load(a.save()); for (let t = 64; t < 120; t++) for (const q of [a, c]) { const [steer, thr, btn] = over(t); q.step({ steer: Math.round(steer), thr, btn }, null); } assert.equal(a.hash(), c.hash()); }
});

/* George, 2026-12-25: tight and loose trucks change how he balances in a turn; tight ones slide a little easier, and still turn. Good riders squat on loose boards */
test('his weight on the trucks: the stock board rides as before, tight wants more lean or a squat, loose answers more, and a squat in a turn opens it and then tightens it', () => {
  const ride = (trucks, press, ticks, f, v = 11.2) => { const b = createSlider(createCourse({ bumps: [], halfW: 1e5, grade: 0.02 })); Object.assign(b.opt, { trucks, press, weigh: 1, body: 1 }); b.place(0, 0, 0, v); const rows = []; for (let t = 0; t < ticks; t++) { const [steer, thr] = f(t); b.step({ steer: Math.round(steer * 127), thr: Math.round(thr * 127), btn: 0 }, null); rows.push({ r: b.s.r, k: Math.abs(b.s.lat) / b.s.speed ** 2, push: b.s.push, risk: b.s.risk, h: b.s.h, on: b.s.on }); } rows.b = b; return rows; };
  const held = (lean, low) => (t) => [lean * Math.min(1, t / 15), low], curve = (trucks, lean, low, press = 1) => { const q = ride(trucks, press, 110, held(lean, low)); assert.ok(!q.some((x) => x.on), `${trucks} ${lean} ${low} grips`); return q.at(-1).k; };
  for (const lean of [0.4, -0.6, 0.8]) for (const low of [0, 0.8]) { const a = curve(0.3, lean, low, 0), b = curve(0.3, lean, low); assert.ok(Math.abs(a / b - 1) < 0.02, `stock, ${lean} ${low}: ${a} ${b}`); }
  for (const lean of [0.4, -0.6, 0.8]) {
    const [loose, stock, tight, looseLow, stockLow, tightLow] = [[0, 0], [0.3, 0], [1, 0], [0, 0.8], [0.3, 0.8], [1, 0.8]].map(([T, low]) => curve(T, lean, low));
    assert.ok(loose > stock * 1.08 && tight < stock * 0.9, `${lean}: ${loose} ${stock} ${tight}`); assert.ok(looseLow - tightLow < (loose - tight) * 0.7, 'low, the boards are nearer to each other'); assert.ok(Math.abs(stockLow / stock - 1) < 0.05, 'a squat alone steers nothing');
  }
  const letsGo = (trucks, low) => { const q = ride(trucks, 1, 500, (t) => [Math.max(0, t - 30) / 400, low]); return (q.findIndex((x) => x.on) - 30) / 400; };
  assert.ok(letsGo(1, 0) < letsGo(0.3, 0) - 0.015 && letsGo(0.3, 0) < letsGo(0, 0) - 0.015, `${letsGo(1, 0)} ${letsGo(0.3, 0)} ${letsGo(0, 0)}`); assert.ok(letsGo(1, 0) > 0.8, 'only a little');
  const dive = (trucks, press) => ride(trucks, press, 200, (t) => [0.55, t >= 90 && t < 140 ? 0.7 : 0], 8);
  for (const trucks of [0, 0.3, 1]) { const q = dive(trucks, 1), r = q.map((x) => x.r), before = r[88]; assert.ok(Math.min(...r.slice(90, 112)) < before * 0.9, `${trucks}: opens`); assert.ok(Math.max(...r.slice(108, 140)) > before * 1.1, `${trucks}: tightens`); assert.ok(!q.some((x) => x.on), 'and does not let go'); assert.ok(r.every((x, i) => i < 30 || x > 0), 'never turns the other way'); }
  assert.ok(Math.abs(dive(0.3, 1).at(-1).h - dive(0.3, 0).at(-1).h) < 0.05, 'where the turn ends up is the same');
  for (const side of [1, -1]) { const q = ride(1, 1, 110, held(side * 0.7, 0)).at(-1), s = ride(0.3, 1, 110, held(side * 0.7, 0)).at(-1); assert.ok((q.push * side) - Math.atan(q.k * 11 * 11 / 9.81) > (s.push * side) - Math.atan(s.k * 11 * 11 / 9.81) + 0.03, 'on tight trucks he hangs further off the board than the turn holds up'); }
  { const f = (t) => [Math.sin(t / 25) * 0.9, Math.sin(t / 40) * 0.7], q = ride(0.9, 1, 120, f), c = createSlider(createCourse({ bumps: [], halfW: 1e5, grade: 0.02 })); Object.assign(c.opt, q.b.opt); c.load(q.b.save()); for (let t = 120; t < 240; t++) { const [a, b] = f(t); for (const s of [q.b, c]) s.step({ steer: Math.round(a * 127), thr: Math.round(b * 127), btn: 0 }, null); } assert.equal(q.b.hash(), c.hash()); }
});

test('his weight on the trucks: twenty minutes of wild slides throw him on no trucks, weak or strong', () => {
  for (const trucks of [0, 0.3, 1]) for (const body of [0.5, 1]) {
    let seed = 5, falls = 0, slides = 0; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 40; n++) {
      const b = createRider(createCourse({ bumps: [], halfW: 1e6, grade: 0.08 }), {}); Object.assign(b.opt, { trucks, body }); b.place(0, 0, 0, 6 + rnd() * 10); let left = 0, steer = 0, thr = 0, btn = 0, to = [0, 0], was = false;
      for (let t = 0; t < 1800; t++) {
        if (left-- <= 0) { left = 10 + rnd() * 50; const k = rnd(); to = [(rnd() * 2 - 1) * 127, (rnd() * 2 - 1) * 110]; btn = k < 0.35 ? BTN.SLIDE : 0; }
        steer = Math.round(steer + (to[0] - steer) * 0.25); thr = Math.round(thr + (to[1] - thr) * 0.2); b.step({ steer, thr, btn }, () => {});
        if (b.s.on && !was) slides++; was = b.s.on; if (b.m.move === MOVE.FALL) { falls++; b.place(b.s.x, b.s.z, b.s.h, 10); }
      }
    }
    assert.ok(slides > 150, `${slides} slides`); assert.equal(falls, 0, `trucks ${trucks}, strength ${body}: ${falls} falls in ${slides} slides`);
  }
});
