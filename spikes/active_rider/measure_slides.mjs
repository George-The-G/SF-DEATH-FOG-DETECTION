/* node spikes/active_rider/measure_slides.mjs: the same scripted thumbs through today's slides and the slidey-wheel board. */
import { createCourse } from './course.js';
import { createSlider } from '../../site/v3/game/skater/slide.js';
import { createBody } from '../../site/v3/game/sim/rider.js';
const MPH = 2.237, SL = 4, wide = (grade) => createCourse({ bumps: [], halfW: 400, grade });
const ramp = (t, from, ticks, a, b) => a + (b - a) * Math.min(1, Math.max(0, (t - from) / ticks));
export const THUMBS = {
  'carve only, held': (t) => ({ steer: ramp(t, 20, 12, 0, 100), thr: 0, btn: 0 }),
  'small swipe, eased back': (t) => ({ steer: t < 50 ? ramp(t, 20, 8, 0, 75) : ramp(t, 50, 12, 75, 0), thr: 60, btn: t >= 22 && t < 62 ? SL : 0 }),
  'swipe, held in the middle': (t) => ({ steer: ramp(t, 20, 8, 0, 72), thr: 60, btn: t >= 22 ? SL : 0 }),
  'swipe, held right over': (t) => ({ steer: ramp(t, 20, 10, 0, 127), thr: 60, btn: t >= 22 ? SL : 0 }),
  'lean over slowly, no swipe': (t) => ({ steer: ramp(t, 20, 45, 0, 127), thr: 60, btn: 0 }),
  'crouch, wind up, throw while rising': (t) => ({ steer: t < 30 ? ramp(t, 5, 15, 0, -100) : ramp(t, 30, 5, -100, 127), thr: t < 28 ? 100 : t < 48 ? -25 : 80, btn: t >= 33 ? SL : 0 }),
};
function run(kind, f, v, slick = 0.4, grade = 0.08) {
  const c = wide(grade), b = kind === 'new' ? createSlider(c, { slick }) : createBody(c.world); if (kind === 'old') b.s.slick = slick; b.place(0, 0, 0, v); let half = 0, end = 0, wasF = b.s.fakie, peak = 0, rate = 0, turn = 0, h = 0, at = 0, said = []; if (kind === 'old') b.s.slick = slick;
  let begun = 0; for (let t = 0; t < 300; t++) { const i = f(t); i.steer = Math.round(i.steer); i.thr = Math.round(i.thr); kind === 'new' ? b.step(i, (m) => said.push(m)) : b.step(i, {}, (type, id) => { if (type === 'bail') said.push({ name: 'FELL' }); });
    const slid = kind === 'new' ? b.s.on : b.s.state === 2; if (slid && !begun) begun = t; if (b.s.fakie !== wasF) { half++; wasF = b.s.fakie; if (!at) at = t; } const d = b.s.h - h; turn += Math.atan2(Math.sin(d), Math.cos(d)); h = b.s.h; peak = Math.max(peak, Math.abs(b.s.slide)); if (t > 40) rate = Math.max(rate, Math.abs(b.s.slideV)); if (begun && !slid && !end) end = t; if (end && t > end) break; if (b.s.speed < 0.5) { end = end || t; break; } }
  return `${half ? `${half * 180} (side on after ${((at - begun) / 60).toFixed(1)} s)` : `${(peak * 57.3).toFixed(0)} deg`}, ${((end || 300) - begun) / 60 > 0 ? (((end || 300) - begun) / 60).toFixed(1) : 0} s, ${(v * MPH).toFixed(0)} to ${(b.s.speed * MPH).toFixed(0)} mph, path turned ${(turn * 57.3).toFixed(0)}, ${said.map((m) => m.name)}`;
}
if (process.argv[1].endsWith('measure_slides.mjs')) {
  for (const v of [8, 13, 18]) { console.log(`\n${Math.round(v * MPH)} mph`); for (const k in THUMBS) for (const kind of ['old', 'new']) console.log(`  ${kind === 'old' ? k.padEnd(36) : ''.padEnd(36)} ${kind === 'old' ? 'today' : 'new  '} ${run(kind, THUMBS[k], v)}`); }
  console.log('\nwheels, held in the middle, 29 mph'); for (const sl of [0, 0.4, 0.8, 1]) for (const kind of ['old', 'new']) console.log(`  slick ${sl} ${kind} ${run(kind, THUMBS['swipe, held in the middle'], 13, sl)}`);
  // a 90 degree corner: how far down the street before the board heads across it
  console.log('\nmetres run on before a 90 degree turn, 8% hill'); for (const v of [9, 13, 18]) for (const slick of [0.4, 1]) for (const kind of ['old', 'new']) { const out = []; for (const n of [0, 25, 45, 65]) { const c = wide(0.08), b = kind === 'new' ? createSlider(c, { slick }) : createBody(c.world); b.place(0, 0, 0, v); b.s.slick = slick; let far = 0; for (let t = 0; t < 600 && Math.abs(b.s.h) < 1.5 && b.s.speed > 1; t++) { b.step({ steer: t < n ? Math.min(78, t * 12) : 105, thr: 40, btn: t > 1 && t < n ? SL : 0 }, kind === 'new' ? null : {}, () => {}); far = Math.max(far, b.s.x); } out.push(`${(n / 60).toFixed(1)} s slide: ${far.toFixed(0)}${Math.abs(b.s.h) < 1.5 ? ' (stopped)' : ''}`); } console.log(`  ${Math.round(v * MPH)} mph, slick ${slick}, ${kind}: ${out.join(', ')}`); }
  // how hard each turns at a steady angle: sideways pull in g
  const a = createSlider(wide(0)); console.log('\nsideways push of the wheels (g) by slide angle, new:'); for (const v of [5, 10, 15, 20]) console.log(`  ${Math.round(v * MPH)} mph: ${[5, 8, 15, 30, 50, 90].map((d) => `${d}°: turns ${(a.tyre(d / 57.3, v) * Math.cos(d / 57.3)).toFixed(2)} brakes ${(a.tyre(d / 57.3, v) * Math.sin(d / 57.3)).toFixed(2)}`).join(' | ')}`);
  const rnd = (cut) => { let b = createSlider(wide(0.08)), n = 7, i; b.place(0, 0, 0, 10); for (let t = 0; t < 7200; t++) { n = Math.imul(n, 1103515245) + 12345 | 0; if (t % 20 === 0) i = { steer: ((n >>> 16) & 255) - 128, thr: ((n >>> 8) & 127) - 40, btn: (n >>> 4) & 4 }; if (t === cut) { const s = b.save(); b = createSlider(wide(0.08)); b.load(s); } b.step(i); if (b.s.speed < 2) b.place(b.s.x, b.s.z, 0, 10); } return b.hash(); }; console.log('\ntwo minutes of random thumb, hashes', rnd(-1), rnd(-1), rnd(3000));
  let worst = 0; { const b = createSlider(wide(0.08)); b.place(0, 0, 0, 14); for (let t = 0; t < 300; t++) { b.step({ steer: t < 5 ? 0 : 127, thr: 60, btn: t > 6 ? SL : 0 }); if (b.s.on && t > 12) { const g = Math.abs(b.s.r) - (worst.p ?? 99); if (g > 0) worst = { p: Math.abs(b.s.r), up: (worst.up || 0) + g }; else worst = { p: Math.abs(b.s.r), up: worst.up || 0 }; } } console.log('spin gained after a throw, thumb held right over (rad/s in all):', worst.up.toFixed(2)); }
}
