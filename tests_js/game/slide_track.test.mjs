/* The tilt of a road, on the test page: a banked corner holds longer and draws a slowing slide in, an off-camber one lets go sooner and runs wide. None of it is written down anywhere as a rule for a corner. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTrack } from '../../spikes/active_rider/track.js';
import { createSlider } from '../../spikes/active_rider/slide.js';

const board = (only) => { const c = createTrack({ only }), S = createSlider(c); S.opt.weigh = 1; const p = c.spot(24); return { c, S, s: S.s, from: c.corners[0].from, place: (mph) => S.place(p.x, p.z, p.h, mph / 2.237) }; };
/** A rider who looks half a second ahead along the middle of the road and leans for it. */
const aim = (b) => { const s = b.s, v = Math.max(2, s.speed), a = b.c.spot(b.c.find(s.x, s.z).s + v * 0.45), d = Math.atan2(a.z - s.z, a.x - s.x) - s.h, need = 2 * Math.sin(d) * v / 0.45 / 12.4, m = Math.min(1, Math.abs(need)); return Math.round(((-0.45 + Math.sqrt(0.2025 + 2.2 * m)) / 1.1) * Math.sign(need) * 127); };
const slips = (only, mph) => { const b = board(only); b.place(mph); for (let i = 0; i < 700; i++) { if (b.c.find(b.s.x, b.s.z).s > b.c.corners[0].to) break; b.S.step({ steer: aim(b), thr: 0, btn: 0 }, null); if (b.s.on) return true; } return false; };

test('the ground under a board is the ground that is drawn: its slopes and how it curves up', () => {
  const t = createTrack({ laps: 1 }), e = 0.02, T = 0.06; for (let s = 5; s < t.length - 5; s += 2.3) for (const l of [-3, 0, 2.5]) {
    const p = t.spot(s, l), vx = 9 * Math.cos(p.h + 0.3), vz = 9 * Math.sin(p.h + 0.3), q = { ...t.at(p.x, p.z, vx, vz) }; assert.ok(Math.abs(q.y - p.y) < 1e-4);
    assert.ok(Math.abs((t.y(p.x + e, p.z) - t.y(p.x - e, p.z)) / (2 * e) - q.gx) < 0.005); assert.ok(Math.abs((t.y(p.x, p.z + e) - t.y(p.x, p.z - e)) / (2 * e) - q.gz) < 0.005);
    assert.ok(Math.abs((t.y(p.x + vx * T, p.z + vz * T) - 2 * t.y(p.x, p.z) + t.y(p.x - vx * T, p.z - vz * T)) / T / T - q.lift) < 0.4, `lift at ${s}`);
  }
});
test('round the same corner the bank grips at a speed that breaks a flat one loose, and off camber lets go sooner than flat', () => {
  const limit = (k) => { let m = 16; while (m < 45 && !slips(k, m)) m++; return m; }, off = limit('off camber'), flat = limit('flat'), bank = limit('banked'); assert.ok(off < flat && flat + 4 < bank, `${off} ${flat} ${bank} mph`);
});
/** Slide from the middle of the corner on; where the board is off the middle of the road, + to the inside. */
const slide = (only, mph) => { const b = board(only), out = []; b.place(mph); for (let i = 0, n = 0; i < 540 && b.s.speed > 1.3; i++) { const f = b.c.find(b.s.x, b.s.z), at = f.s, l = f.l; if (at > b.c.corners[0].to) break; const go = at > b.from + 9; b.S.step({ steer: go ? Math.min(120, n * 32) : aim(b), thr: 0, btn: go && n > 1 ? 4 : 0 }, null); if (go) { n++; out.push(l); } } return out; };
test('sliding: the bank draws the board to the apex, off camber takes it wide', () => {
  const [bank, flat, off] = ['banked', 'flat', 'off camber'].map((k) => slide(k, 28)); assert.ok(Math.max(...bank) > 2.5, 'bank'); assert.ok(Math.min(...off) < Math.min(...flat) - 1, 'off camber');
});
test('fast enough, a slide on the bank goes out first and comes in only once it has slowed', () => {
  const l = slide('banked', 36), out = Math.min(...l); assert.ok(out < -0.5, `${out}`); assert.ok(Math.max(...l.slice(l.indexOf(out))) > 1.5);
});
