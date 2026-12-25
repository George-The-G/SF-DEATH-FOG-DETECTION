/* The trial slide controls of spikes/active_rider: a thumb drawn as a path goes through ui/thumb.js and the slidey-wheel board. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { createSlider } from '../../spikes/active_rider/slide.js';
import { SETUPS } from '../../spikes/active_rider/setups.js';
import { createCourse } from '../../spikes/active_rider/course.js';

/** path: [[ms, x, y], ...] on a 390 x 844 screen, straight lines between. Returns what the board did, 13 m/s to begin with. */
export function ride(path, { trial = true, grade = 0.08, ms = 3500 } = {}) {
  const th = createThumb(trial ? { hook: true, rise: true, kick: true } : {}), b = createSlider(createCourse({ bumps: [], halfW: 400, grade })), out = { half: 0, thr: [], hooks: 0, kicks: 0, said: [], sit: 9, top: 0 };
  th.size(390, 844, 844 * 0.7, 1); b.place(0, 0, 0, 13); let k = 0, last = null; th.down(1, path[0][1], path[0][2], 0);
  const at = (t) => { while (k < path.length - 2 && t > path[k + 1][0]) k++; const [t0, x0, y0] = path[k], [t1, x1, y1] = path[k + 1], u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0))); return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u]; };
  for (let t = 8; t < ms; t += 8) { const p = at(t); if (!last || p[0] !== last[0] || p[1] !== last[1]) th.move(1, ...p, t); last = p; if (Math.floor(t / 16.667) === Math.floor((t - 8) / 16.667)) continue; const i = th.read(t); if (i.btn & 2) out.hooks++; if (i.btn & 8) out.kicks++; b.step(i, (m) => out.said.push(m.name)); if (b.s.on && t < path[path.length - 1][0] + 400) out.sit = Math.min(out.sit, b.s.sit); out.half = Math.max(out.half, Math.abs(b.s.turned)); out.top = Math.max(out.top, b.s.top); }
  return out;
}
const OUT = [[200, 190, 700], [330, 285, 700]], START = [0, 190, 700];

test('a swipe held out to the side stays a check, however long', () => { for (const grade of [0.02, 0.08, 0.2]) { const r = ride([START, ...OUT, [3400, 285, 700]], { grade }); assert.equal(r.half, 0); assert.equal(r.hooks, 0); assert.ok(r.top > 0.95 && r.top < 1.25); } });
test('a slow lean held out stays a check too, and a hook finishes it', () => { const lean = [START, [200, 190, 700], [900, 285, 700], [1500, 285, 700]]; assert.equal(ride([...lean, [3400, 285, 700]]).half, 0); assert.equal(ride([...lean, [1630, 285, 730], [1740, 252, 732], [3400, 252, 732]]).half, 1); });
test('a U after the swipe, down and back in, makes one 180, soon or after a while', () => { for (const wait of [320, 600, 900]) { const t = 330 + wait, r = ride([START, ...OUT, [t + 1, 285, 700], [t + 120, 285, 730], [t + 230, 250, 732], [3400, 250, 732]]); assert.equal(r.half, 1, `hook after ${wait} ms`); } });
test('sliding the thumb back slowly only stands the skater up', () => { const r = ride([START, ...OUT, [600, 285, 700], [1200, 285, 735], [3400, 285, 735]]); assert.equal(r.half, 0); assert.ok(r.sit < 0.2); });
test('a wound-up sweep without a hook is a hard check', () => { const r = ride([START, [150, 110, 660], [400, 110, 660], [520, 285, 665], [3400, 285, 665]]); assert.equal(r.half, 0); assert.ok(r.top > 1.05 && r.top < 1.35); });
test('from a full crouch, coming part of the way back while sweeping stands up, and does not spin', () => {
  for (const sweep of [120, 160, 400]) { const end = 700 + sweep, path = [START, [250, 190, 610], [700, 190, 610], [end, 285, 655], [3400, 285, 655]], now = ride(path), today = ride(path, { trial: false });
    assert.ok(now.sit < 0.25, `trial ${now.sit}`); assert.ok(today.sit > 0.9, `today ${today.sit}`); assert.equal(now.half, 0); }
});
test('a flat sweep out of a crouch stays low', () => { const r = ride([START, [250, 190, 640], [700, 190, 640], [860, 285, 646], [3400, 285, 646]]); assert.ok(r.sit > 0.9, `${r.sit}`); });
test('a Board choice keeps the same rules: a held lean is a check, a hook a 180', async () => {
  const { SETUPS } = await import('../../spikes/active_rider/setups.js');
  for (const board of [SETUPS.kick, SETUPS.race]) for (const v of [9, 13, 18]) for (const hook of [false, true]) {
    const b = createSlider(createCourse({ bumps: [], halfW: 400, grade: 0.08 })); b.opt.board = board; b.place(0, 0, 0, v); let half = 0;
    for (let t = 0; t < 400; t++) { b.step({ steer: Math.round(Math.min(127, Math.max(0, (t - 20) * 13))), thr: 60, btn: (t > 21 ? 4 : 0) | (hook && t >= 80 && t < 88 ? 2 : 0) }); if (b.s.on) half = Math.max(half, Math.abs(b.s.turned)); } // from a dead stop it may roll away backwards, which is no 180
    assert.equal(half, hook ? 1 : 0, `${board.name} ${v} ${hook}`);
  }
});

/* a carve with the thumb 60 of 78 px out, then a push further out by px over ms */
const carve = (px, over, end = 2600) => [START, [500, 250, 700], [900, 250, 700], [900 + over, 250 + px, 700], [end, 250 + px, 700]];
test('a short push further out kicks a carving board loose, and a harder one brings it round further', () => {
  const soft = ride(carve(18, 50), { ms: 1500 }), hard = ride(carve(34, 40), { ms: 1500 }); assert.ok(soft.kicks >= 1 && hard.kicks > soft.kicks, `${soft.kicks} ${hard.kicks}`);
  assert.ok(hard.top > 0.6 && soft.top < hard.top - 0.1, `${soft.top} ${hard.top}`); assert.equal(hard.half + soft.half, 0); assert.equal(ride([START, [500, 250, 700], [2600, 250, 700]]).kicks, 0);
});
test('steering is not a kick: leaning in at any pace, easing further out, or moving up and down', () => {
  for (const ms of [120, 200, 300, 500, 900]) assert.equal(ride([START, [ms, 262, 700], [2000, 262, 700]]).kicks, 0, `lean in ${ms} ms`);
  assert.equal(ride([START, [500, 240, 700], [900, 240, 700], [1500, 264, 700], [2600, 264, 700]]).kicks, 0); assert.equal(ride([START, [500, 250, 700], [900, 250, 700], [980, 256, 735], [2600, 256, 735]]).kicks, 0);
});
test('a kick is stronger near the limit of grip than well inside it, and never makes a 180', () => {
  const go = (steer, n) => { const b = createSlider(createCourse({ bumps: [], halfW: 400, grade: 0.08 })); let top = 0, half = 0; b.place(0, 0, 0, 13); for (let t = 0; t < 200; t++) { b.step({ steer: t < 30 ? 0 : steer, thr: 0, btn: t >= 70 && t < 70 + n ? 8 : 0 }); if (b.s.on) { top = Math.max(top, Math.abs(b.s.slide)); half = Math.max(half, Math.abs(b.s.turned)); } } return [top, half]; };
  assert.equal(go(105, 2)[0] > 0.4, true); assert.equal(go(60, 2)[0], 0); assert.ok(go(60, 5)[0] < go(85, 5)[0]); for (const n of [2, 3, 5, 12]) for (const steer of [60, 85, 105, 127, -105]) assert.equal(go(steer, n)[1], 0);
});
test('a hook still makes a 180 after a kick, a long slow one late in a slide', () => {
  const go = (at) => { const b = createSlider(createCourse({ bumps: [], halfW: 400, grade: 0.08 })); let from = 0, spin = 0, half = 0; b.place(0, 0, 0, 17); for (let t = 0; t < 240; t++) { b.step({ steer: t < 30 ? 0 : t < at + 12 ? 105 : 0, thr: 0, btn: t >= 70 && t < 74 ? 8 : t >= at && t < at + 7 ? 2 : 0 }); from ||= b.s.hook ? t : 0; if (from) spin = Math.max(spin, Math.abs(b.s.r)); half = Math.max(half, b.s.on ? Math.abs(b.s.turned) : 0); } return [half, spin]; };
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
  const th = createThumb({ hook: true, rise: true, kick: true }), b = createSlider(createCourse({ bumps: [], halfW: 400, grade: 0.08 })); th.letGo = true; b.opt.board = board; th.size(390, 844, 591, 1); b.place(0, 0, 0, v); th.down(1, path[0][1], path[0][2], 0); let half = 0; const end = path.at(-1)[0];
  for (let t = 8; t < end + 1800; t += 8) {
    if (t <= end) { const k = path.findIndex((q) => q[0] >= t), [a, x0, y0] = path[k - 1], [c, x1, y1] = path[k], u = (t - a) / (c - a); if (x0 !== x1 || y0 !== y1) th.move(1, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, t); } else if (t - 8 <= end) th.up(1, t);
    if (Math.floor(t / 16.667) !== Math.floor((t - 8) / 16.667)) { b.step(th.read(t)); if (b.s.on) half = Math.max(half, Math.abs(b.s.turned)); }
  }
  return half;
};
test('letting go: out to the side is a 180, with a flick a 360, back home or in a plain carve nothing', () => {
  for (const d of [1, -1]) {
    const x = 195 + 85 * d, out = [[0, 195, 690], [200, 195, 690], [320, x, 690], [900, x, 690]];
    assert.equal(letGoRide(out), 1); assert.equal(letGoRide([...out, [955, x + 55 * d, 690]]), 2); assert.equal(letGoRide([...out, [1200, 200, 690]]), 0);
    assert.equal(letGoRide([[0, 195, 690], [200, 195, 690], [600, 195 + 50 * d, 690], [1400, 195 + 50 * d, 690]]), 0);
  }
});
test('no board skips back against a held lean, whatever the trucks, and a held check stays short of square', () => {
  for (const board of [null, SETUPS.kick, SETUPS.race]) for (const [trucks, rebound] of [[0, 1], [0.4, 0.5], [0.4, 0], [1, 1]]) for (const v of [7, 12, 17]) for (const steer of [70, 100, 118, 127]) {
    const b = createSlider(createCourse({ bumps: [], halfW: 900, grade: 0.08 })); b.opt.board = board; b.opt.trucks = trucks; b.opt.rebound = rebound; b.place(0, 0, 0, v); let back = 0, most = 0;
    for (let t = 0; t < 110; t++) { b.step({ steer: Math.round(Math.min(1, t / 12) * steer), thr: 0, btn: 0 }); if (b.s.speed > 4) back = Math.min(back, b.s.r); most = Math.max(most, Math.abs(b.s.slide)); }
    assert.ok(back > -0.5, `${board?.name} ${trucks} ${v} ${steer} ${back}`); assert.ok(most < 1.25, `${most}`);
  }
});
