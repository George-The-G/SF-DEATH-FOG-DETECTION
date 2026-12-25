/* The trial slide controls of spikes/active_rider: a thumb drawn as a path goes through ui/thumb.js and the slidey-wheel board. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createThumb } from '../../site/v3/game/ui/thumb.js';
import { createSlider } from '../../spikes/active_rider/slide.js';
import { createCourse } from '../../spikes/active_rider/course.js';

/** path: [[ms, x, y], ...] on a 390 x 844 screen, straight lines between. Returns what the board did, 13 m/s to begin with. */
export function ride(path, { trial = true, grade = 0.08, ms = 3500 } = {}) {
  const th = createThumb(trial ? { hook: true, rise: true } : {}), b = createSlider(createCourse({ bumps: [], halfW: 400, grade })), out = { half: 0, thr: [], hooks: 0, said: [], sit: 9, top: 0 };
  th.size(390, 844, 844 * 0.7, 1); b.place(0, 0, 0, 13); let k = 0, last = null; th.down(1, path[0][1], path[0][2], 0);
  const at = (t) => { while (k < path.length - 2 && t > path[k + 1][0]) k++; const [t0, x0, y0] = path[k], [t1, x1, y1] = path[k + 1], u = Math.min(1, Math.max(0, (t - t0) / (t1 - t0))); return [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u]; };
  for (let t = 8; t < ms; t += 8) { const p = at(t); if (!last || p[0] !== last[0] || p[1] !== last[1]) th.move(1, ...p, t); last = p; if (Math.floor(t / 16.667) === Math.floor((t - 8) / 16.667)) continue; const i = th.read(t); if (i.btn & 2) out.hooks++; b.step(i, (m) => out.said.push(m.name)); if (b.s.on && t < path[path.length - 1][0] + 400) out.sit = Math.min(out.sit, b.s.sit); out.half = Math.max(out.half, Math.abs(b.s.turned)); out.top = Math.max(out.top, b.s.top); }
  return out;
}
const OUT = [[200, 190, 700], [330, 285, 700]], START = [0, 190, 700];

test('a swipe held out to the side stays a check, however long', () => { for (const grade of [0.02, 0.08, 0.2]) { const r = ride([START, ...OUT, [3400, 285, 700]], { grade }); assert.equal(r.half, 0); assert.equal(r.hooks, 0); assert.ok(r.top > 1.1 && r.top < 1.57); } });
test('a slow lean held out stays a check too, and a hook finishes it', () => { const lean = [START, [200, 190, 700], [900, 285, 700], [1500, 285, 700]]; assert.equal(ride([...lean, [3400, 285, 700]]).half, 0); assert.equal(ride([...lean, [1610, 280, 740], [1700, 280, 740]]).half, 1); });
test('a small hook down after the swipe makes one 180, at once or after a while', () => { for (const wait of [0, 300, 900]) { const t = 330 + wait, r = ride([START, ...OUT, [t + 1, 285, 700], [t + 170, 278, 735], [3400, 278, 735]]); assert.equal(r.half, 1, `hook after ${wait} ms`); } });
test('sliding the thumb back slowly only stands the skater up', () => { const r = ride([START, ...OUT, [600, 285, 700], [1200, 285, 735], [3400, 285, 735]]); assert.equal(r.half, 0); assert.ok(r.sit < 0.2); });
test('a wound-up sweep without a hook is a hard check', () => { const r = ride([START, [150, 110, 660], [400, 110, 660], [520, 285, 665], [3400, 285, 665]]); assert.equal(r.half, 0); assert.ok(r.top > 1.2); });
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
