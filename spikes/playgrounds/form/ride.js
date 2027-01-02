/* Form check: a ride that plays back exactly. No DOM.
     const ride = rideOf(id) or { id, name, mph, grade, seconds, size, points }   the thumb and the hill, nothing else: ridden again it is the same ride for as long as the skater is the same
     const film = shoot(ride)                                                      he rides it as in the game (skater/player2.js), and every tick is kept as he was drawn: film.frames[tick]
     look(frame, pose)                                                             a kept tick, as render/entities.js draws it. It takes the kept joints, so it shows what was seen, whatever pose.js does today
     packed(frames) and unpacked(text)                                             a stretch of film as whole numbers, small enough for a note */
import { createBody, dress } from '../../../site/v3/game/skater/player2.js';
import { createRig, stepRig } from '../../../site/v3/game/render/rig.js';
import { poseName } from '../../../site/v3/game/render/entities.js';
import { SKATER_SCALE } from '../../../site/v3/game/render/scale.js';
import { newThumb } from '../../../site/v3/game/ui/hand.js';
import { FRESH, rideOf as gearOf, styleOf } from '../../../site/v3/game/open/gear.js';
import { STATE } from '../../../site/v3/game/core/const.js';
import { street } from '../../../site/v3/animations/street.js';

export const TICK = 1 / 60, HZ = 60, KEPT = 30; // KEPT: pictures a second in a note
const SIZE = [390, 844, 590], MID = [195, 700];

// @sec: the rides. x, y: px the thumb is from where it touched, right and up (up is low)
const mix = (a, b, f) => a + (b - a) * Math.min(1, Math.max(0, f)), weave = (px, every, t) => px * Math.min(1, t / 0.3) * Math.cos((2 * Math.PI * t) / every); // a cosine, so that he weaves about the middle of the road
const slides = (t) => { const q = t % 5, side = t % 10 < 5 ? 1 : -1, kick = Math.min(1, Math.max(0, (q - 1.1) / 0.09)), home = q < 2.2 ? 0 : Math.min(1, (q - 2.2) / 0.25); return [side * mix(mix(0, -20, q / 0.35), 78, kick) * (1 - home), mix(0, 12, q / 0.8) * (1 - home)]; };
export const RIDES = [
  { id: 'carves', name: 'Carves', mph: 14, grade: 0.03, seconds: 15, at: (t) => [weave(55, 5, t), 0] },
  { id: 'fast', name: 'Fast carves', mph: 24, grade: 0.055, seconds: 12, at: (t) => [weave(40, 3, t), 14] },
  { id: 'low', name: 'Low carves', mph: 20, grade: 0.05, seconds: 12, at: (t) => [weave(48, 4, t), mix(0, 48, t / 0.8)] },
  { id: 'slides', name: 'Slides', mph: 25, grade: 0.11, seconds: 9, at: slides },
  { id: 'grab', name: 'Grabbed slide', mph: 31, grade: 0.07, seconds: 3.4, at: (t) => [mix(0, -100, (t - 0.6) / 0.1) * (1 - Math.min(1, Math.max(0, (t - 2.6) / 0.25))), mix(0, 50, (t - 0.1) / 0.3)], buttons: [[70, 150, 132]] }, // the thumb can't grab by itself here, so the grab's button is held: ticks from, to, bits (core/const.js)
  { id: 'tuck', name: 'Tall to tuck', mph: 28, grade: 0.07, seconds: 10, at: (t) => [0, 20 - 45 * Math.cos((2 * Math.PI * t) / 5)] },
];
/** A thumb written as a function, as the touches it makes: [ms, 0 down 1 move 2 up, x, y]. */
const touches = (at, seconds) => { const out = []; for (let i = 0; i < seconds * HZ; i++) { const [x, y] = at(i / HZ); out.push([Math.round((i * 1000) / HZ), i ? 1 : 0, Math.round(MID[0] + x), Math.round(MID[1] - y)]); } return out; };
export function rideOf(id) { const { at, ...q } = RIDES.find((r) => r.id === id) || RIDES[0]; return { ...q, thumb: 2, size: SIZE, points: touches(at, q.seconds) }; }

// @sec: riding
/** He on his board with the thumb of a ride, a tick at a time. Touches count from the first tick after they came, live and played back alike. */
export function start(ride) {
  const body = createBody(street('good', ride.grade)), th = Object.assign(newThumb(), ride.thumb === 2 ? { follow: true } : null), pose = { id: 'now' }, rig = createRig(true); Object.assign(body.s, gearOf(FRESH), { stance: 1 }); th.stance = 1; th.size(...ride.size, 1); body.place(0, 0, 0, ride.mph / 2.23694); body.s.stance = 1;
  const frames = []; let k = 0, hand = null, name0 = null;
  function step() {
    const ms = (frames.length * 1000) / HZ, s = body.s, pts = ride.points;
    for (; k < pts.length && pts[k][0] <= ms + 0.01; k++) { const [t, kind, x, y] = pts[k]; if (kind === 0) th.down(1, x, y, t); else if (kind === 1) th.move(1, x, y, t); else th.up(1, t); hand = kind === 2 ? null : [x, y]; }
    if (ride.thumb === 2) th.feel(s.state === STATE.AIR, s.state === STATE.SLIDE, s.round || 0, s.slide || 0); else th.feel(s.air > 0, s.on); // 2: read as the game does it (ui/thumb_ui.js). Notes from before keep the ride they were made on
    const r = th.read(ms); body.step({ steer: r.steer, thr: r.thr, btn: (ride.buttons || []).reduce((q, [a, z, bits]) => (frames.length >= a && frames.length < z ? q | bits : q), r.btn), intent: th.intent(ms, body.sim.s.speed) }, { tick: frames.length, wetMinute: 0, cars: null }, () => {});
    const { ownBody, ownStyle } = pose; Object.assign(pose, s, { ownBody, ownStyle }); dress(pose, STYLE); rig.scale = SKATER_SCALE; rig.pitch = pose.trick ? 0 : pose.deckAt ? pose.deckAt[1] : 0; name0 = poseName(pose, name0); stepRig(rig, pose, name0, TICK, pose.slide || 0);
    frames.push(keep(pose, rig, hand)); return frames[frames.length - 1];
  }
  return { ride, frames, step, get over() { return !!body.s.afoot || body.s.speed < 1; } };
}
const STYLE = styleOf(FRESH);
export function shoot(ride) { const r = start(ride); for (let i = 0; i < ride.seconds * HZ; i++) { r.step(); if (r.over) break; } return film(r); }
export const film = (r) => ({ ride: r.ride, from: 0, every: 1, frames: r.frames });

// @sec: a kept tick
const NUMS = ['x', 'z', 'h', 'yaw', 'air', 'tilt', 'slide', 'speed', 'state', 'fakie', 'grab', 'kick', 'crouch'], WHOLE = new Set(['state', 'fakie', 'grab']), JO = 51;
/* the road is drawn level, so its height and slope are not kept. A frame is one row of numbers: NUMS, thumb there or not, its x and y, face, bow there or not and its 2, top there or not and its 3, the deck's 7, the joints' 51 */
export const AT = { hand: NUMS.length, face: NUMS.length + 3, bow: NUMS.length + 4, top: NUMS.length + 7, deck: NUMS.length + 11, j: NUMS.length + 18 }, LONG = AT.j + JO;
export function keep(p, rig, hand) {
  const o = new Float32Array(LONG); NUMS.forEach((k, i) => { o[i] = k === 'yaw' ? p.yaw ?? p.h : +p[k] || 0; }); if (hand) o.set([1, ...hand], AT.hand); o[AT.face] = rig.face; if (rig.bow) { o[AT.bow] = 1; o[AT.bow + 1] = rig.bow[0]; o[AT.bow + 2] = rig.bow[1]; } if (rig.top) { o[AT.top] = 1; for (let i = 0; i < 3; i++) o[AT.top + 1 + i] = rig.top[i]; }
  if (p.deckAt) o.set(p.deckAt, AT.deck); o.set(rig.j, AT.j); return o;
}
export const get = (f, k) => f[NUMS.indexOf(k)], joints = (f) => f.subarray(AT.j, AT.j + JO), handOf = (f) => (f[AT.hand] ? [f[AT.hand + 1], f[AT.hand + 2]] : null), faceOf = (f) => f[AT.face], setFace = (f, v) => { f[AT.face] = v; }, topOf = (f) => (f[AT.top] ? f.subarray(AT.top + 1, AT.top + 4) : null);
/** What entities.skater() takes, out of a kept tick. */
export function look(f, pose = {}) {
  NUMS.forEach((k, i) => { pose[k] = f[i]; }); pose.fakie = !!pose.fakie; pose.stance = 1; pose.rawSlide = true; pose.move = undefined; pose.trick = pose.y = pose.pitch = pose.bank = 0; pose.bio = true; pose.deckAt = f.subarray(AT.deck, AT.deck + 7); // bio: the deck is drawn as the simulation has it
  pose.body = (mem) => { mem.j.set(joints(f)); mem.face = f[AT.face]; mem.bow = f[AT.bow] ? f.subarray(AT.bow + 1, AT.bow + 3) : null; mem.top = topOf(f); }; return pose;
}

const SMALL = 1000, scaleOf = (i) => (i >= AT.hand && i < AT.face ? 1 : i < NUMS.length && WHOLE.has(NUMS[i]) ? 1 : SMALL);
/** frames from..to (ticks) as text, KEPT a second, half of that in a stretch over ten seconds, so that it fits in a note. x is counted from the first. */
export function packed(frames, from, to) { const out = [], every = (HZ / KEPT) * (to - from > 10 * HZ ? 2 : 1), x0 = Math.round(frames[from][0]); for (let i = from; i < to + every && i < frames.length; i += every) for (let k = 0; k < LONG; k++) out.push(Math.round((frames[i][k] - (k ? 0 : x0)) * scaleOf(k))); return { v: 1, from, every, long: LONG, x0, n: out.join() }; }
export function unpacked(q) { if (!q || q.v !== 1 || q.long !== LONG) return null; const n = q.n.split(',').map(Number), frames = []; for (let i = 0; i + LONG <= n.length; i += LONG) { const f = new Float32Array(LONG); for (let k = 0; k < LONG; k++) f[k] = n[i + k] / scaleOf(k); f[0] += q.x0; frames.push(f); } return { from: q.from, every: q.every, frames }; }
/** A kept stretch as a film of its own, every tick; first: the tick of the ride it starts at. */
export function filmOfKept(q, ride) { const n = (q.frames.length - 1) * q.every, frames = []; for (let i = 0; i <= n; i++) frames.push(filmAt(q, q.from + i).slice()); return { ride, first: q.from, from: 0, every: 1, frames }; }
/* the numbers of a kept tick that are angles, and those that are not mixed */
const TURNS = new Set([...['h', 'yaw', 'slide'].map((k) => NUMS.indexOf(k)), AT.face, AT.deck + 1, AT.deck + 2, AT.deck + 3]), STEPS = new Set([...[...WHOLE].map((k) => NUMS.indexOf(k)), AT.hand, AT.bow, AT.top]);
/** Between two kept ticks, for slow motion. */
export function between(a, b, u, out = new Float32Array(LONG)) { for (let i = 0; i < LONG; i++) { let d = b[i] - a[i]; if (TURNS.has(i)) d = Math.atan2(Math.sin(d), Math.cos(d)); out[i] = STEPS.has(i) ? (u < 0.5 ? a : b)[i] : a[i] + d * u; } if (!a[AT.hand] || !b[AT.hand]) out.set((u < 0.5 ? a : b).subarray(AT.hand, AT.hand + 3), AT.hand); return out; }
/** A film at a tick with a fraction; q: { from, every, frames }. */
export function filmAt(q, tick, out) { const v = Math.max(0, Math.min(q.frames.length - 1, (tick - q.from) / q.every)), i = Math.floor(v), n = Math.min(q.frames.length - 1, i + 1); return between(q.frames[i], q.frames[n], v - i, out); }
