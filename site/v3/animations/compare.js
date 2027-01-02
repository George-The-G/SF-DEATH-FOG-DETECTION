/* The Compare tab of the animations playground, without a page: up to four riders side by side under the same thumb on the same road, each on a board of his own. What is compared is data (comparisons.js); any setting of the board page can be compared without writing anything (`oneSetting`).
     const C = createCompare({ before }); C.load('wheels'); C.step(1 / 60); C.riders[0].value
   A side: { name, set: { 'deck.wb': 20, 'truck.angle.rear': '+8' }, shape?, lb?, tune: { 'slide_sense.BRACE.on': false }?, old: true? }
     set    settings by the keys of game/open/settings.js; '+8' is so much more than the board has. A third word turns one of them alone: front, rear, bs (boardside), rs (roadside)
     tune   numbers in the code for this side alone: file.TABLE.key of the files in TABLES
     old    rides beta's code instead of this branch's: `before` is player2.js as beta has it. playground.mjs build and tools/play/compare.mjs fetch it by themselves, so nobody writes an old version by hand
   Command line: tools/play/compare.mjs. Guide: docs/PLAYGROUNDS.md, "Compare boards". */
import * as now from '../game/skater/player2.js';
import { freshBuild, heightOf } from '../game/skater/workshop.js';
import { settings } from '../game/open/settings.js';
import { wearOf, gearOf, builtOf, DRAWN_AS } from '../game/open/gear.js';
import { newThumb } from '../game/ui/hand.js';
import { J } from '../game/render/rig.js';
import { BTN } from '../game/core/const.js';
import * as slide_sense from '../game/skater/slide_sense.js';
import * as board_sim from '../game/skater/board_sim.js';
import * as biomech from '../game/skater/biomech.js';
import * as arms from '../game/skater/arms.js';
import * as deck_ride from '../game/skater/deck_ride.js';
import * as ride2 from '../game/skater/ride2.js';
import * as rider from '../game/skater/rider.js';
import * as pose from '../game/render/pose.js';
import * as wheel_wear from '../game/skater/wheel_wear.js';
import { darkOf, sweeps, FAINT } from '../game/render/marks.js';
import { street } from './street.js';
import { COMPARISONS } from './comparisons.js';
import { wholeRider } from './whole.js';
import { SHOWS } from './shows.js';
import { carried } from './chaos.js';

const TICK = 1 / 60, DEG = 180 / Math.PI, MPH = 2.23694, FT = 3.281, TABLES = { slide_sense, board_sim, biomech, arms, deck_ride, ride2, rider, pose, wheel_wear };
export const MOST = 4, SECONDS = 20;
export const SHAPES = { none: 'No kick', single: 'Single kick', double: 'Double kick' };
export const ROADS = { good: ['Good pavement', 0.02], bad: ['Bad pavement', 0.034], dirt: ['Dirt', 0.062] }; // name, how steep: about what keeps his speed
export const PACES = { 1: 'Full speed', 0.5: 'Half speed', 0.2: '5 times slower' };
/** What he does. mph: how fast unless the comparison says. wide, every: how far the thumb goes to each side (px) and how long there and back takes (s). hold: how long a slide is held (ms). kick: s from one push to the next. once: s, then it begins again from the start; a side may have a `plan` there, how else he carries his body (chaos.js, found by tools/play/calm.mjs). grab: he holds the board by the hand in every slide, by its number in GRAB_AT (sim/tricks.js); a side may have its own. shove: how hard somebody pushes him sideways at his middle every four seconds, by turns from both sides (kg m/s; 150 nearly throws him). steep: how much steeper the road is, so that he keeps his speed. watch: what tells the sides apart there. */
export const RIDES = {
  straight: { name: 'Straight', mph: 22, watch: 'shake' }, carves: { name: 'Quick carves', mph: 12, wide: 55, every: 2.6, watch: 'lean' }, turns: { name: 'Long turns', mph: 9, wide: 55, every: 5, watch: 'lean' },
  pushes: { name: 'Pushes', mph: 4, kick: 1.2, steep: () => -0.06, watch: 'ahead' }, fast: { name: 'Speed wobble', mph: 46, steep: (mph) => 0.012 + 0.000054 * mph * mph, watch: 'shake' }, slides: { name: 'Slides', mph: 25, hold: 1200, steep: () => 0.05, watch: 'slide' }, shoves: { name: 'Shoves', mph: 16, shove: 150, steep: () => 0.01, watch: 'tips' }, slide: { name: 'One slide', mph: 29, hold: 1500, once: 3.4, steep: () => 0.05, watch: 'chaos' }, steer: { name: 'You steer', mph: 14, watch: 'lean' } };
/** What is measured on every ride, all of it over the last four seconds. least: the smallest span the graph shows. feel: a smaller difference nobody would see [our own judgement]. */
export const MEASURES = {
  lean: { name: 'Board leans', unit: '\u00b0', least: 5, feel: 0.5 }, turn: { name: 'Tightest turn', unit: ' ft', feel: 2 }, rise: { name: 'Rises and sinks', unit: ' cm', least: 4, feel: 0.5 }, shake: { name: 'Shakes', unit: '\u00b0/s', least: 15, feel: 1 },
  left: { name: 'Sudden shove he can take on his weakest side', unit: ' lb', least: 40, feel: 2 }, chaos: { name: 'Chaos, on average', unit: '\u00b0', least: 3, feel: 0.2 }, tips: { name: 'A shove tips him by', unit: '\u00b0', least: 10, feel: 1 }, slide: { name: 'Slides at', unit: '\u00b0', least: 15, feel: 3 }, tilt: { name: 'Shoulders tilt', unit: '\u00b0', least: 15, feel: 2 }, legs: { name: 'Legs as the wheels grip, + tense, \u2212 loose', unit: ' %', least: 15, feel: 10 },
  pull: { name: 'His hand pulls with at most', unit: ' lb', least: 20, feel: 3 }, apart: { name: 'Weight away from where today\'s body has it', unit: ' cm', least: 20, feel: 2 }, brake: { name: 'His last slide slowed him by', unit: ' mph a second', feel: 0.6 }, warm: { name: 'Wheels warmer by', unit: ' \u00b0F', least: 40, feel: 10 }, hook: { name: 'Hooks into the turn with, of his weight', unit: ' %', feel: 3 }, mark: { name: 'Darkest line on the road', unit: ' %', least: 30, feel: 3 }, room: { name: 'Least room under the deck', unit: ' mm', least: 40, feel: 3 }, ahead: { name: 'Ahead of the first', unit: ' ft', feel: 2 } };
const GRAPHED = ['lean', 'left', 'tips', 'chaos', 'pull', 'apart', 'rise', 'shake', 'slide', 'tilt', 'legs', 'warm', 'mark', 'room'];

// @sec: settings by name
const ALL = settings().filter((s) => !s.key.startsWith('gear.') && !s.soon), GROUPS = { deck: 'Deck', truck: 'Trucks', bushing: 'Bushings', stack: 'Bushings', wheels: 'Wheels', weights: 'Weight under the deck', measure: 'Inside the trucks', weight: 'Rider' }, WAYS = { front: 'front', rear: 'rear', bs: 'boardside', rs: 'roadside' };
/** What may be turned for one truck or one bushing alone on the page; by key all of them can. */
const APART = { 'truck.angle': ['front', 'rear'], 'bushing.duro': ['bs', 'rs'] };
/** Its name where the part it belongs to isn't written beside it. */
const FULL = { 'wheels.core': 'Wheel core', 'weights.lb': 'Weight under the deck', 'weights.behind': 'Weight behind the truck', 'weights.below': 'Weight below the deck', 'truck.angle': 'Baseplate' }, PART = { wheels: 'Wheel', bushing: 'Bushing' };
const fullName = (key, name) => FULL[key] ?? (PART[key.split('.')[0]] ? `${PART[key.split('.')[0]]} ${name.toLowerCase()}` : name);
/** A setting by its key: { key, name, full, unit, list?, min, max, step, group, way, s }, or undefined. */
export function settingOf(key) {
  const [a, b, w] = key.split('.'), s = ALL.find((q) => q.key === (b ? `${a}.${b}` : a)); if (!s) return; const way = s.ways.find((q) => q.way === (w ?? (s.ways[0].way || ''))); if (!way) return;
  const f = s.field ?? { min: 90, max: 350, step: 5 }; return { key, full: fullName(s.key, s.name) + (w ? `, ${WAYS[w]}` : ''), name: w ? `${s.name}, ${WAYS[w]}` : s.name, unit: s.unit, list: s.list, min: f.min, max: f.max, step: f.step, say: f.say, group: GROUPS[a], way, s };
}
/** All settings the page offers, in the order of the board page. */
export const offered = () => ALL.flatMap((s) => [s.key, ...(APART[s.key] ?? []).map((w) => `${s.key}.${w}`)]).map(settingOf);
const more = (v) => typeof v === 'string' && /^[+-]\d/.test(v);
export function put(base, key, v) {
  const q = settingOf(key); if (!q) throw new Error(`no setting "${key}"`);
  if (key === 'weight') base.lb = more(v) ? base.lb + Number(v) : v; else q.way.put(base.build, more(v) && !q.list ? { v: Number(v), by: true } : { v });
}
/** What a board has there now. Front and boardside speak for both. */
export function valueOf({ build, lb }, key) {
  const [g, k, w] = key.split('.'), end = build[w === 'rear' ? 'rear' : 'front']; if (g === 'weight') return lb; if (g === 'deck') return build[k]; if (g === 'wheels') return build.wheels[k]; if (g === 'weights') return build.weights[0]?.[k] ?? 0;
  if (g === 'bushing') return end[w === 'rs' ? 'rs' : 'bs'][k]; return k === 'height' ? Math.round(heightOf(end) * 10) / 10 : end[k];
}
const UNITS = { way: ' in', in: ' in', mm: ' mm', turn: ' turns', eighth: '/8 in', '%': ' %', A: 'A', lb: ' lb' };
/** A value in words: 45 mm, +8°, Fat cone. */
export function said(key, v) { const { list, unit } = settingOf(key); if (list) return (list.find((q) => q[0] === v) ?? [v, String(v)])[1]; const n = more(v) ? `${v[0] === '-' ? '\u2212' : '+'}${v.slice(1)}` : String(v).replace('-', '\u2212'); return `${n}${UNITS[unit] ?? unit}`; }

// @sec: comparisons
/** Any one setting from low to high of what people really use, and the start board on beta's code. */
export function oneSetting(key, extra = {}) {
  const q = settingOf(key); if (!q) throw new Error(`no setting "${key}"`); const at = q.way.at.filter((a) => a.usual), ends = q.list ? (at.length > MOST - 1 ? [at[0], at[Math.floor(at.length / 2)], at.at(-1)] : at) : [at[0], at.at(-1)], [ride, road, watch, much] = SHOWS[q.s.key] ?? ['carves', 'good'];
  const value = (a) => (a.by ? `${a.v < 0 ? '-' : '+'}${Math.abs(a.v)}` : a.v);
  return { id: `one:${key}`, name: q.full, look: [q.say && `${q.say}.`, much < 1 && 'On none of these rides would anyone notice it.'].filter(Boolean).join(' '), ride, road, ...(GRAPHED.includes(watch) && { watch }), shape: 'double', lb: 200, ...extra, sides: [...ends.map((a) => ({ name: `${q.full} ${said(key, value(a))}`, set: { [key]: value(a) } })), { name: 'Old', old: true }] };
}
const tableOf = (path) => { const [file, name, key] = path.split('.'), t = TABLES[file]?.[name]; return t && key in t ? [t, key] : null; };
/** What a comparison names that this checkout doesn't have, in words. Empty: it can be shown. A mistake in it looks the same, so a new one is run once (compare.mjs). */
export function missing(c) {
  const out = []; for (const s of c.sides) { for (const k in s.set) { const q = settingOf(k), v = s.set[k]; if (!q) out.push(`setting ${k}`); else if (q.list ? !q.list.some((l) => l[0] === v) : !more(v) && !(v >= q.min && v <= q.max)) out.push(`${k} can't be ${v}`); } for (const k in s.tune) if (!tableOf(k)) out.push(`number ${k}`); if (s.shape && !SHAPES[s.shape]) out.push(`shape ${s.shape}`); }
  if (!RIDES[c.ride]) out.push(`ride ${c.ride}`); if (!ROADS[c.road ?? 'good']) out.push(`road ${c.road}`); if (c.watch && !MEASURES[c.watch]) out.push(`measure ${c.watch}`); if (!c.sides.length || c.sides.length > MOST) out.push(`a place for ${c.sides.length} sides: 1 to ${MOST}`); return out;
}
/** The ready ones this checkout can show, in their order. */
export const ready = () => COMPARISONS.filter((c) => !missing(c).length);

/** Runs f with one side's numbers in the code's tables, and puts them back. */
function tuned(tune, f) {
  if (!tune) return f(); const was = Object.keys(tune).map((k) => { const [t, key] = tableOf(k); return [t, key, t[key], tune[k]]; });
  try { for (const [t, key, , v] of was) t[key] = v; return f(); } finally { for (const [t, key, v] of was) t[key] = v; }
}
/** How far one shoulder hangs lower than the other as he is drawn, degrees. */
const tiltOf = (p) => { const j = p.ownBody?.joints, a = J.SHN * 3, b = J.SHT * 3; return j ? Math.asin((j[a + 1] - j[b + 1]) / (Math.hypot(j[a] - j[b], j[a + 1] - j[b + 1], j[a + 2] - j[b + 2]) || 1)) * DEG : 0; };
export const SHOVE = 2 / 4.448; const left = []; // one sudden shove, kg m/s, as the lb that would add up to it in half a second. Spread over that half second he can take about 2.4 times as much
const biggest = (list) => list.reduce((m, v) => Math.max(m, Math.abs(v)), 0);

/** alone: no page draws the riders, so their poses are worked out here. */
export function createCompare({ before = null, alone = false } = {}) {
  const mem = { j: new Float32Array(51) }; let set = null, owed = 0, held = null, drawn = false;
  const C = { active: false, riders: [], t: 0, grade: 0, before, get set() { return set; }, mph: () => set.mph || RIDES[set.ride].mph, watch: () => (set.watch && set.ride === set.home ? set.watch : RIDES[set.ride].watch) };
  /** Which comparison: an id of comparisons.js, `one:<setting>`, or one written out. Sides on beta's code are left out where that isn't at hand. */
  C.load = (what) => {
    const c = typeof what !== 'string' ? what : what.startsWith('one:') ? oneSetting(what.slice(4)) : COMPARISONS.find((q) => q.id === what); if (!c) throw new Error(`no comparison "${what}"`); const bad = missing(c); if (bad.length) throw new Error(`not here: ${bad.join(', ')}`);
    set = { road: 'good', shape: 'double', lb: 200, mph: 0, pace: 1, ...structuredClone(c), home: c.ride }; set.sides = set.sides.filter((s) => !s.old || C.before).map((s) => ({ set: {}, ...s })); C.riders = []; return C;
  };
  /** C.wrap: a change to everyone's road, for trials (knocks.js); C.still: a ride that would begin again doesn't (chaos.js). */
  C.boardOf = (side) => { const base = { build: freshBuild(side.shape || set.shape), lb: side.lb || set.lb }, order = Object.keys(side.set).sort((a, b) => ALL.indexOf(settingOf(a).s) - ALL.indexOf(settingOf(b).s) || a.length - b.length); for (const k of order) put(base, k, side.set[k]); if (side.worn) for (const w of base.build.worn ?? []) Object.assign(w, side.worn); return base; };
  function mount(side) {
    const api = side.old ? C.before : now, board = C.boardOf(side), body = tuned(side.tune, () => { const b = api.createBody(C.wrap ? C.wrap(street(set.road, C.grade)) : street(set.road, C.grade)); b.setPreset(null, board); return b; }), kit = wearOf({ ...gearOf({}), board: DRAWN_AS[board.build.shape] }).kit; kit.built = builtOf(board.build, board.lb); // drawn on his own board, as he is in the game
    body.place(0, 0, 0, C.mph() / MPH); body.s.stance = 1; // on the board he then rides
    const th = newThumb(); th.stance = 1; th.size(390, 844, 590, 1); return { side, api, body, th, kit, pose: {}, on: false, logs: Object.fromEntries([...GRAPHED, 'bend'].map((k) => [k, []])), mph: C.mph(), out: 0, grip: 0, brake: 0, came: 0, hook: 0, now: 0, back: 99, trail: [], laid: null, is: {} };
  }
  /** The same ride for one side alone, a tick further with every call: whole.js looks ahead with it. */
  const scout = (side) => { const S = createCompare({ before: C.before, alone: true }); S.wrap = C.wrap; S.load({ ...set, pace: 1, sides: [{ ...side, whole: undefined }] }); S.set.home = set.home; S.still = true; S.reset(); return () => { S.step(TICK + 1e-7); const q = S.riders[0]; q.grade = S.grade; return q; }; };
  C.reset = () => { const r = RIDES[set.ride]; C.grade = ROADS[set.road][1] + (set.ride === set.home && set.steep !== undefined ? set.steep : r.steep ? r.steep(C.mph()) : 0); C.riders = set.sides.map(mount); each((q) => { q.whole = q.side.whole && set.ride !== 'steer' ? wholeRider(scout(q.side)) : null; }); C.t = owed = 0; drawn = false; if (held) press(); };
  const each = (f) => C.riders.forEach(f), press = () => each((q) => q.th.down(1, held.x, held.y, C.t * 1000));
  /** The thumb on the page, px from the middle of its pad. */
  C.down = (x, y) => { held = { x: 195 + x, y: 690 + y }; press(); };
  C.move = (x, y) => { if (!held) return; held = { x: 195 + x, y: 690 + y }; each((q) => q.th.move(1, held.x, held.y, C.t * 1000)); };
  C.up = () => { if (!held) return; held = null; each((q) => q.th.up(1, C.t * 1000)); };
  /** Where the made-up thumb is at t s, px from the middle, or null: no thumb. */
  function thumbAt(t) {
    const own = set.ride === set.home ? set : {}, r = RIDES[set.ride]; if (r.every) return [(own.wide ?? r.wide) * Math.sin(2 * Math.PI * t / (own.every ?? r.every)), own.up ?? 0]; if (r.shove) return [0, own.up ?? 0]; if (!r.hold) return null;
    if (r.once) { const ms = t * 1000, f = Math.min(1, Math.max(0, (ms - 700) / 90)), end = 790 + (own.hold ?? r.hold); return [(own.way ?? 1) * (-20 * Math.min(1, ms / 300) * (1 - f) + 100 * f) * (1 - Math.min(1, Math.max(0, (ms - end) / 250))), own.up ?? 0]; }
    const q = (t % 4) * 1000, side = Math.floor(t / 4) % 2 ? -1 : 1, f = Math.min(1, Math.max(0, (q - 900) / 90)), end = 900 + (own.hold ?? r.hold), o = q < end ? f : f * Math.max(0, 1 - (q - end) / 200); return [side * (95 * o - 20 * Math.min(1, q / 300) * (1 - f)), 0];
  }
  function tick() {
    const nudge = set.ride === 'fast' && Math.floor((C.t + TICK + 3) / 4) > Math.floor((C.t + 3) / 4); C.t += TICK; const ms = C.t * 1000, p = set.ride === 'steer' ? null : thumbAt(C.t), first = !drawn; drawn = !!p;
    each((q) => {
      if (p) { if (first || !q.on) { q.th.down(1, 195, 690, ms); q.on = true; } q.th.move(1, 195 + p[0], 690 + p[1] + (q.side.up ?? 0), ms); }
      const s = q.body.s, bs = q.body.sim.s; let i = { steer: 0, thr: 0, btn: 0 }; q.th.feel(s.air > 0, s.on); if (p || set.ride === 'steer') { const k = q.th.read(ms); i = { steer: k.steer, thr: k.thr, btn: k.btn, intent: q.th.intent(ms, bs.speed) }; }
      const grab = q.side.grab ?? set.grab; if (grab !== undefined && p && RIDES[set.ride].hold && Math.abs(p[0]) > 40) i.btn |= BTN.HOLD | (grab > 3 ? BTN.BOOST : grab); // he takes the board by the hand for as long as the slide is asked for
      const kick = RIDES[set.ride].kick; if (kick && C.t % kick < 0.15) i = { steer: 0, thr: 80, btn: BTN.GRAB };
      if (nudge) { bs.phiFV += 0.6; bs.phiRV += 0.6; bs.r += 0.15; } // a small knock every four seconds
      const shove = RIDES[set.ride].shove; if (shove && Math.floor((C.t + 1) / 4) > Math.floor((C.t + 1 - TICK) / 4)) { const r = q.body.sim.bio.s, m = q.body.sim.bio.cfg.mass; q.from = r.thetaLat; r.thetaLatV += (Math.floor((C.t + 1) / 4) % 2 ? 1 : -1) * shove * r.hCom / (q.body.sim.bio.heavy?.[0] || 1.08 * m * r.hCom * r.hCom); } // the same push for everyone: who is harder to tip, tips more slowly
      if (set.keep && set.ride === set.home && RIDES[set.ride].hold && C.t % 4 < 0.9) { const f = 1 + (C.mph() / MPH / Math.max(1, bs.speed) - 1) * 0.12; bs.vx *= f; bs.vz *= f; bs.speed *= f; } // every slide begins at the same speed
      q.asked = i; if (q.side.plan) i = carried(i, q.side.plan, Math.round(C.t * 60) - 1, set.way ?? 1);
      tuned(q.side.tune, () => q.body.step(i, {}, () => {})); if (alone) { C.draw(q, 1, 0, {}); q.pose.ownBody?.(mem, q.pose, TICK, q.pose.slide); } if (q.whole) { const s = q.body.s; q.whole.step(s.x, s.z, s.stance); } note(q);
    });
    const x0 = C.riders[0].body.s.x; each((q) => { q.is.ahead = Math.round((q.body.s.x - x0) * FT * 10) / 10 + 0; });
  }
  /* the lines his wheels leave, as render/entities.js draws them: [x, z, along, half, how strong, which way]. Gives back the strongest just laid */
  function lay(q, bs) {
    const s = q.body.s, R = s.rolls; if (!R || s.air > 0.05) { q.laid = null; return q.dark = 0; } const c = Math.cos(bs.psi), n = Math.sin(bs.psi), at = R.at.map(([a, b]) => [s.x + c * a - n * b, s.z + n * a + c * b]), was = q.laid;
    if (!was) { q.laid = { at, shed: [...R.shed] }; return q.dark = 0; } const gap = Math.hypot(at[0][0] - was.at[0][0], at[0][1] - was.at[0][1]); if (gap < 0.25) return q.dark ?? 0;
    q.dark = 0; for (let w = 0; w < 4; w++) { const [x, z] = at[w], [u, v] = was.at[w], far = Math.hypot(x - u, z - v), wide = sweeps(R.wide[w], R.long[w], bs.slide), a = darkOf(Math.max(0, R.shed[w] - was.shed[w]) / (Math.max(0.05, far) * wide)); q.dark = Math.max(q.dark, a); if (a > FAINT) q.trail.push([(x + u) / 2, (z + v) / 2, far, wide, a, Math.atan2(z - v, x - u)]); }
    while (q.trail.length && (q.trail.length > 360 || q.trail[0][0] < s.x - 10)) q.trail.shift(); q.laid = { at, shed: [...R.shed] }; return q.dark;
  }
  function note(q) {
    const bs = q.body.sim.s, bio = q.body.sim.bio, r = bio.s, L = q.logs, up = 100 * (r.hCom - (bio.flex?.z ?? 0)), across = Math.abs(bs.slide); // cm, his middle over the road
    if (across > 0.26) { if (!q.out++) q.came = bs.speed; } else { if (q.out > 12) q.brake = Math.max(0, q.came - bs.speed) * MPH / (q.out * TICK); if (q.out > 12 && bs.speed > 3) q.grip = r.tenseLegs * 100; q.out = 0; } // how tense his legs are at the moment the wheels hold again
    /* the pull as the wheels take hold, from the moment the board comes back until a third of a second after */
    if (across > 0.5) { q.back = 0; q.now = 0; } else if (q.back < 20 && across < 0.35) { q.back++; q.now = Math.max(q.now, Math.abs(bs.latA) / 9.81); q.hook = 100 * q.now; }
    L.mark.push(lay(q, bs) * 100);
    q.mean = (q.mean ?? bs.r) + (bs.r - (q.mean ?? bs.r)) * 0.12; q.tall = (q.tall ?? up) + (up - (q.tall ?? up)) * 0.01; const quick = (bs.r - q.mean) * DEG;
    if (bio.spare) { const o = bio.spare(left); let least = o[0]; for (let i = 1; i < 8; i++) least = Math.min(least, o[i]); L.left.push(least * SHOVE); } // from the side he is weakest on
    L.lean.push((bs.phiF + bs.phiR) / 2 * DEG); L.tips.push((r.thetaLat - (q.from ?? r.thetaLat)) * DEG); if (q.side.chaos) { const l = q.side.chaos, f = Math.min(l.length - 1, C.t * 10), a = Math.floor(f); L.chaos.push(l[a] + (l[Math.min(l.length - 1, a + 1)] - l[a]) * (f - a)); } L.pull.push(bio.told ? bio.told.hand / 4.448 : 0); L.apart.push(q.whole?.off ?? 0); L.rise.push(up - q.tall); L.shake.push(quick); L.slide.push(bs.slide * DEG); L.tilt.push(tiltOf(q.pose)); L.legs.push(r.tenseLegs * 100); L.warm.push(Math.max(bs.tFL, bs.tFR, bs.tRL, bs.tRR) * 1.8); const ride = q.body.sim.hw.ride; if (ride?.room && ride.spring) L.room.push(Math.max(0, 1000 * (ride.room((bs.phiF + bs.phiR) / 2) - ride.spring.over * bio.flex.z))); L.bend.push(Math.abs(q.mean) / Math.max(1, bs.speed)); if (L.lean.length > 240) for (const k in L) L[k].shift();
    if (C.t > 0.7) { q.sum = (q.sum || 0) + quick * quick; q.n = (q.n || 0) + 1; } q.mph = bs.speed * MPH;
  }
  /** The numbers of a rider now, by MEASURES. A turn wider than 100 ft is no turn: null. */
  C.numbers = (q) => { const L = q.logs, late = L.rise.slice(-160), bend = biggest(L.bend); return { lean: biggest(L.lean), apart: set.sides.some((s) => s.whole) ? biggest(L.apart) : null, pull: set.sides.some((s) => (s.grab ?? set.grab) !== undefined) ? biggest(L.pull) : null, left: L.left.length ? L.left.reduce((a, v) => a + v, 0) / L.left.length : null, tips: RIDES[set.ride].shove ? biggest(L.tips) : null, chaos: RIDES[set.ride].once && q.side.chaos ? q.side.chaos.reduce((a, v) => a + v, 0) / q.side.chaos.length : null, turn: bend > 1 / 30 ? FT / bend : null, rise: late.length ? Math.max(...late) - Math.min(...late) : 0, shake: Math.sqrt((q.sum || 0) / (q.n || 1)), slide: biggest(L.slide), tilt: biggest(L.tilt), legs: q.grip, brake: q.brake, hook: q.hook, mark: biggest(L.mark), warm: biggest(L.warm), room: L.room.length ? Math.min(...L.room) : null, ahead: q.is.ahead ?? 0 }; };
  C.step = (dt) => { if (!C.riders.length) C.reset(); if (set.ride !== 'steer') dt *= Number(set.pace); owed += Math.min(0.1, Math.max(0, dt)); while (owed >= TICK - 1e-9) { owed -= TICK; tick(); } if (RIDES[set.ride].once && C.t >= ((set.ride === set.home && set.once) || RIDES[set.ride].once) && !C.still) { const logs = C.riders.map((q) => q.logs.chaos); C.reset(); C.riders.forEach((q, n) => { q.logs.chaos = logs[n]; }); } if (set.ride === 'steer' && Math.min(...C.riders.map((q) => q.mph)) < 2) C.reset(); };
  /** One rider as render/entities.js draws him, at the place the page gives him. */
  C.draw = (q, id, z, colors, x = 0) => { const s = q.body.s, own = q.pose.ownBody, style = q.pose.ownStyle; Object.assign(q.pose, s); q.pose.ownBody = own; q.pose.ownStyle = style; if (q.pose.figure) tuned(q.side.tune, () => q.api.dress(q.pose, null)); /* his look keeps the numbers it was made with */ if (q.whole) q.pose.fallen = q.whole.now; return Object.assign(q.pose, colors, { kit: q.kit, id, x, z, y: s.y + (s.x - x) * C.grade }); };
  /** What is on the page now, as an entry for comparisons.js or for compare.mjs run. */
  C.line = () => JSON.stringify(Object.fromEntries(Object.entries({ ...set, id: undefined, home: undefined, steep: set.ride === set.home ? set.steep : undefined, mph: set.mph || undefined, pace: set.pace === 1 ? undefined : set.pace }).filter(([, v]) => v !== undefined)));
  return C;
}
