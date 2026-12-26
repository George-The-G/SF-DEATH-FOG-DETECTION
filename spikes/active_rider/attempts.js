/* EXPERIMENT, not in the game: the test bed's slides, what is measured of an attempt, and riding one again from its record. No DOM, deterministic, so a record saved on the page gives
   the same numbers in Node (replay.mjs) as long as the physics has not changed, and shows what a change did to the same thumb when it has. */
import { createSlider } from '../../site/v3/game/skater/slide.js';
import { createCourse } from './course.js';
import { createTrack, CORNER } from './track.js';
import { SETUPS } from '../../site/v3/game/skater/setups.js';

export const MPH = 2.237;
/** Every attempt at a slide starts the same: this board, these wheels, straight down the middle. Goofy, so right is heelside. */
export const SAME = { board: 'plain', slick: 0.4, tight: 0.3, lively: 0.5 };
/** mph and hill it starts on; what to do; goal: what the numbers are held against. angle: degrees across, hold: s inside it, low: how crouched while sliding (0 tall, 1 full), half: half turns, slip: false if the wheels must not let go. */
export const SLIDES = [
  { id: 'heel', name: 'Heelside check', mph: 25, grade: 0.08, say: 'Swipe right and hold the slide for about a second. Ease back in and roll on.', goal: { angle: [40, 75], hold: 0.8, half: 0 } },
  { id: 'toe', name: 'Toeside check', mph: 25, grade: 0.08, say: 'Swipe left and hold the slide for about a second. Ease back in and roll on.', goal: { angle: [40, 75], hold: 0.8, half: 0 } },
  { id: 'rise', name: 'Rise into a stand-up', mph: 28, grade: 0.08, say: 'Get low first. Rise, and swipe right as you come up light. Hold it standing.', goal: { angle: [40, 75], hold: 0.6, low: [-1, 0.35], half: 0 } },
  { id: 'glove', name: 'Glove down', mph: 28, grade: 0.08, say: 'Go right down to the white line and slide right with a hand on the road. Stay low.', goal: { angle: [40, 75], hold: 0.8, low: [0.7, 1], half: 0 } },
  { id: 'feather', name: 'Feathered at speed', mph: 36, grade: 0.1, say: 'A small slide to the right. Hold it shallow with small corrections, then bring it home.', goal: { angle: [20, 45], hold: 1.2, half: 0 } },
  { id: 'half', name: '180', mph: 26, grade: 0.08, say: 'Slide right, let the board come round to a 180, and ride away backwards.', goal: { half: 1 } },
  { id: 'carve', name: 'Carve that grips', mph: 25, grade: 0.08, say: 'Lean hard right, then hard left, low in the turns. The wheels should not let go.', goal: { slip: false } },
  // the same corner three times, to the right, at the same speed: only the tilt of the road differs
  ...[['flat', 'Flat corner'], ['banked', 'Banked corner'], ['off camber', 'Off-camber corner']].map(([road, name]) => ({ id: `turn-${road.replace(' ', '-')}`, road, name, mph: 28, grade: 0.06, say: 'Carve into the right-hander, then slide through the middle of it. Stay on the road.', goal: { half: 0, road: true } })),
];
const OUT = CORNER.straight + CORNER.turn * CORNER.r + CORNER.ease + 12; // m along the road at which such a corner is done
export const LONGEST = 60 * 12; // ticks

/** A slider set up as an attempt's settings say. */
export function rider(set) { const course = !set.road || set.road === 'straight' ? createCourse({ bumps: [], halfW: 24, grade: set.grade }) : createTrack({ grade: set.grade, only: set.road }), s = createSlider(course, { slick: set.slick }); s.course = course; Object.assign(s.opt, { board: SETUPS[set.board] || null, trucks: set.tight, rebound: set.lively, touchy: set.touchy ? 1 : 0, weigh: set.weigh ? 1 : 0, body: set.force ? 1 : 0, press: set.press ? 1 : 0 }); return s; }

/** One line of an attempt, after a tick: what the ride was doing. */
export const seen = (s, course = null) => { const p = course?.spot ? course.find(s.x, s.z) : null, r = [Math.abs(s.slide) * 57.3, s.speed, s.low, s.load, s.risk, s.h, s.turned, s.on || Math.abs(s.slide) > 0.2 ? 1 : 0]; if (p) r.push(p.s, p.l, s.bears); return r; }; // and on a road with corners: how far along, how far to the right of the middle, how hard the wheels are pressed to it

/** Is it over? Rolling again for most of a second after a slide with the thumb quiet, stopped, or long enough. rows: what seen() gave; steer: this tick's. */
export function finished(rows, up, slide = null) {
  const n = rows.length, last = rows[n - 1]; if (n >= LONGEST || last[1] < 1.2) return true; if (slide?.road) return last[8] > OUT; if (last[7]) return false;
  let quiet = 0; while (quiet < n && !rows[n - 1 - quiet][7]) quiet++; return quiet < n ? quiet > (up ? 40 : 75) : up > 90;
}

/** The numbers of an attempt: slide from the ride, thumb from the glass. points: [ms, 0 down 1 move 2 up, x, y]; ticks: [ms, steer, thr, btn]. */
export function measure(slide, rows, ticks = [], points = []) {
  const n = rows.length, first = rows.findIndex((r) => r[7]), on = rows.filter((r) => r[7]), top = Math.max(0, ...on.map((r) => r[0])), [a, b] = slide.goal.angle || [Math.max(15, top - 15), 180], o = {};
  let run = 0, from = 0, best = 0, bestFrom = 0; rows.forEach((r, i) => { if (r[7] && r[0] >= a && r[0] <= b) { if (!run++) from = i; if (run > best) { best = run; bestFrom = from; } } else run = 0; });
  const held = rows.slice(bestFrom, bestFrom + best), mean = held.reduce((t, r) => t + r[0], 0) / (best || 1), last = rows[n - 1], round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d; let turn = 0; for (let i = 1; i < n; i++) { const d = rows[i][5] - rows[i - 1][5]; turn += Math.atan2(Math.sin(d), Math.cos(d)); }
  o.slid = first >= 0; o.secs = round(on.length / 60); o.angle = Math.round(top); o.hold = round(best / 60); o.steady = best ? round(Math.sqrt(held.reduce((t, r) => t + (r[0] - mean) ** 2, 0) / best)) : null;
  o.lost = Math.round((rows[0][1] - Math.min(...rows.map((r) => r[1]))) * MPH); o.turn = Math.round(turn * 57.3); o.half = Math.max(0, ...rows.map((r) => Math.abs(r[6]))); o.balance = round(Math.max(...rows.map((r) => r[4])), 2); o.low = on.length ? round(on.reduce((t, r) => t + r[2], 0) / on.length, 2) : null;
  o.weight = first >= 0 ? round(rows[first][3], 2) : null; o.end = last[1] < 1.2 ? 'stopped' : last[7] ? 'still sliding' : 'rolling'; // weight: on the wheels as they let go, 1 is standing still
  if (slide.road) { const at = rows[first]; o.road = { right: round(Math.max(...rows.map((r) => r[9]))), left: round(-Math.min(...rows.map((r) => r[9]))), slipAt: at ? Math.round(at[8] - CORNER.straight) : null, slipMph: at ? Math.round(at[1] * MPH) : null, pressed: round(Math.max(...rows.map((r) => r[10])), 2) }; }
  if (points.length > 1) { let quick = 0, i0 = 0; const xs = points.filter((p) => p[1] < 2); for (let i = 1; i < xs.length; i++) { while (xs[i][0] - xs[i0][0] > 60) i0++; const dt = xs[i][0] - xs[i0][0]; if (dt > 20) quick = Math.max(quick, Math.abs(xs[i][2] - xs[i0][2]) / dt); } o.thumb = { quick: round(quick, 2), wide: Math.round(Math.max(...xs.map((p) => p[2])) - Math.min(...xs.map((p) => p[2]))), tall: Math.round(Math.max(...xs.map((p) => p[3])) - Math.min(...xs.map((p) => p[3]))), slipAt: first >= 0 && ticks[first] ? Math.round(ticks[first][0] - points[0][0]) : null }; }
  return o;
}

/** The measures worth showing beside the ratings: [name, value, goal, met: true, false or null when there is no goal]. */
export function report(slide, m) {
  const g = slide.goal, out = [], add = (name, value, goal = '', met = null) => out.push([name, value, goal, met]);
  if (g.slip === false) add('Wheels', m.slid ? `let go for ${m.secs} s` : 'gripped', 'grip all the way', !m.slid); else if (!m.slid) { add('Wheels', 'never let go', 'slide', false); return out; }
  if (g.slip !== false) add('Widest angle', `${m.angle}°`, g.angle ? `${g.angle[0]} to ${g.angle[1]}°` : '', g.angle ? m.angle >= g.angle[0] && m.angle <= g.angle[1] : null);
  if (g.hold) add('Held there', `${m.hold} s`, `${g.hold} s or more`, m.hold >= g.hold); if (g.hold && m.steady !== null) add('Drift while holding', `±${m.steady}°`);
  if (g.half !== undefined) add('Half turns', String(m.half), String(g.half), m.half === g.half);
  if (g.low) add('Crouch in the slide', `${Math.round(Math.max(0, m.low) * 100)}%`, g.low[0] > 0 ? `${g.low[0] * 100}% or more` : `${Math.round(g.low[1] * 100)}% or less`, m.low >= g.low[0] && m.low <= g.low[1]);
  if (m.road) { if (m.road.slipAt !== null) { add('Wheels let go at', `${m.road.slipMph} mph`); add('That far into the turn', `${m.road.slipAt} m`); }; const off = Math.max(m.road.left, m.road.right) > 4.4; add('Stayed on the road', off ? 'no' : 'yes', 'yes', !off); add('Widest to the outside', `${Math.max(0, m.road.left)} m`); add('Closest to the inside', `${Math.max(0, m.road.right)} m`); add('Pressed to the road, most', `${Math.round(m.road.pressed * 100)}%`); }
  add('Speed lost', `${m.lost} mph`); add('Balance used up', `${Math.round(m.balance * 100)}%`); if (m.weight !== null) add('Weight on the wheels at the start', `${Math.round(m.weight * 100)}%`); add('Ended', m.end, 'rolling', m.end === 'rolling'); return out;
}

/** Ride a record again with today's physics. Give read to ask today's thumb reader instead of the inputs it sent then: (points, ticks) to a list of [steer, thr, btn]. */
export function again(record, inputs = null) {
  const s = rider(record.set), ticks = typeof record.ticks === 'string' ? JSON.parse(record.ticks) : record.ticks, slide = SLIDES.find((q) => q.id === record.slide), rows = [], from = s.course.spot ? s.course.spot(record.x0) : { x: record.x0 || 0, z: 0, h: 0 }; s.place(from.x, from.z, from.h, slide.mph / MPH);
  for (const [i, t] of ticks.entries()) { const [steer, thr, btn] = inputs ? inputs[i] : t.slice(1); s.step({ steer, thr, btn }, null); rows.push(seen(s.s, s.course)); } return { rows, hash: s.hash(), measured: measure(slide, rows, ticks, typeof record.points === 'string' ? JSON.parse(record.points) : record.points || []) };
}
