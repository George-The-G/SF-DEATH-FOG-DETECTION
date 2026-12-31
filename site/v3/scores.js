/* What scores.html shows: every number of game/sim/points.js, in words. rows() returns [{ title, rows: [[what, points]] }]. A new number without words here fails tests_js/game/points.test.mjs. */
import { TRICK, HELD, SPEED, DRIFT, COMBO, GATES, BLOCK, FILM, MODE } from './game/sim/points.js';
import { T, TRICKS } from './game/sim/tricks.js';
import { isMetric, speed, speedNum, speedUnit } from './game/core/units.js';

const n = (v) => v.toLocaleString('en-US'), each = (v) => `×${v}`;
/* points.js counts in metres and m/s; said in the chosen units (game/core/units.js), so these words are asked for each time */
const dec = (v) => +v.toPrecision(2), perSpeed = (v) => dec(v / speedNum(1)), perLength = (v) => (isMetric() ? v : dec(v * 0.3048)), length = () => (isMetric() ? 'metre' : 'foot');
export const WORDS = {
  timePts: 'Each second under par', parSpeed: 'Par speed', prize: 'Prize by place', rankByPlace: 'Rank by place', rate: 'Each second in the pack, × its level', home: 'Getting down together', drift: 'Sliding together: share of the drift, each',
  near: 'Each second together, per friend', slide: 'Each second sliding together, per friend', hit: 'Crash', get perMs() { return `More for each ${speedUnit()} of it`; }, waymo: 'Waymo', spin: 'Full spin', air: 'Second in the air', chainMost: 'Longest pile-up',
  stop: 'Stop on time', latePerS: 'Lost, each second late', earlyCost: 'Lost, leaving early', comfort: 'Smooth ride, each stop', rider: 'Each rider', get metre() { return `Each ${length()}`; }, earlyPerS: 'Tip, each second early', crashCut: 'Tip lost in a crash',
};
const KIND = { flip: 'Flips', grab: 'Grabs', spin: 'Spins', drift: 'Slides', manual: 'Other tricks', air: 'Other tricks', risk: 'Other tricks' };
const TIMES = new Set(['waymo', 'chainMost']), SHARE = new Set(['crashCut', 'drift']);
const word = (k, v) => (k === 'parSpeed' ? speed(v) : k === 'perMs' ? n(perSpeed(v)) : k === 'metre' ? n(perLength(v)) : Array.isArray(v) ? v.map(n).join(', ') : typeof v === 'string' ? [...v].join(', ') : TIMES.has(k) ? each(v) : SHARE.has(k) ? `${v * 100}%` : n(v));

export function rows() {
  const out = [], groups = new Map();
  for (const [k, pts] of Object.entries(TRICK)) { const t = TRICKS[T[k]], g = KIND[t.kind]; if (!groups.has(g)) groups.set(g, []); groups.get(g).push([t.name, pts ? n(pts) : 'By angle, speed, time']); }
  for (const [title, r] of groups) out.push({ title, rows: r });
  out.push({ title: 'Time and speed', rows: [['Each second in the air', n(HELD.air * 60)], ['Each second of an air grab', n(HELD.grab * 60)], ['Each second of a manual or slide grab', n(HELD.hold * 60)], ['Longest hold that pays', `${HELD.holdMost / 60} s`], ['Any trick at top speed', `×2 at ${speed(SPEED.full)}`], ['Slide checks and spins', `×${SPEED.least} to ×${SPEED.slideMost} by speed`], ['Drift, each tick', `angle × (speed in ${speedUnit()})² × ${dec(DRIFT.rate / speedNum(1) ** 2)}`], ['A good drift', n(DRIFT.good)]] });
  out.push({ title: 'Combo', rows: [['Top multiplier', each(COMBO.most)], ['Repeats that still pay', n(COMBO.repeats)]] });
  out.push({ title: 'Drift gates', rows: [['Gate', n(GATES.points)], ['Longest chain', each(GATES.chainMost)], ['Gold gate', each(GATES.gold)]] });
  out.push({ title: 'Blocking a crossing', rows: [['Each skater let through', n(BLOCK.points)], ['Riding through behind a blocker', n(BLOCK.passer)], ['Each one after the first', `+×${BLOCK.chain}`], ['A Waymo waits', `+×${BLOCK.waymo}`], ['Top multiplier', each(BLOCK.multMax)]] });
  out.push({ title: 'Filming', rows: [['Each second in the shot', n(FILM.base * 60)], ['Close', each(FILM.close)], ['From the side', each(FILM.side)], ['They slide', each(FILM.sliding)], ['You slide', each(FILM.mine)], ['Top multiplier', each(FILM.most)], ['Full scene, from the car', n(FILM.sceneCar)], ['Full scene, from your board', n(FILM.sceneBoard)]] });
  for (const m of Object.values(MODE)) {
    const { name, ranks, perMetre, share, ...rest } = m, r = Object.entries(rest).map(([k, v]) => [WORDS[k] || k, word(k, v)]);
    if (ranks) ranks.forEach((v, i) => { if (v) r.push([`Rank ${'SABCD'[i]}`, share ? `${Math.round(v * 100)}% of all points` : perMetre ? `${n(perLength(v))} a ${length()}` : n(v)]); });
    out.push({ title: name, rows: r });
  }
  return out;
}
