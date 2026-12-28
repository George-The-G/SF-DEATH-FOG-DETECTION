/* Events with friends: what is different about each one when a crew does it together. Everything else is the same for every event, and an event
   that is not named here works by itself: everyone plays it, each for their own score, and the best score wins.
     order: 'time' = the first one down wins. one: the crew earns one score together. seats(k): the mode friend number k plays, if not everyone plays the same.
     lead: friend 0 films the others: over when they are gone, or nobody else is left; next time somebody else does it. eye: what they film with (bestShot). lone: all in one car with friend 0 at the wheel; nobody lines up, nobody wins.
     judge(world): points for doing something with a friend. The relay counts them from everyone's poses, because no device knows for sure where the others were;
     a mode only ever counts what its own player did, so their run can still be checked by playing it again.
   Used by the page (open/match.js) and the relay (server/relay/match.mjs): no DOM, no three.js. */
import { TICK_HZ, STATE } from '../core/const.js';
import { cos, sin } from '../core/dmath.js';
import { frameShot } from './shot.js';
import { FILM, MODE, ranksOf } from '../sim/points.js';
import { freeHalf } from '../world/parking.js';

export const WAIT = 20 * TICK_HZ, SOON = TICK_HZ; // how long friends have to join, and from the last one in to the start, so that every device knows in time
export const COUNT = 3 * TICK_HZ;                  // every mode counts in this long
export const RIDE = 'ride';                       // up the hill on the same bus: no mode, no score

/* who sits where on the start line: metres apart sideways, and the least room to the kerb */
const GAP = { skater: 1.1, car: 2.6, bus: 3.2 }, EDGE = { skater: 0.6, car: 1.2, bus: 1.6 };
/// Where friend k of n starts, from the spot the mode chose: moved sideways, on the street. match = { k, n }.
export function lineUp(world, s, kind, { k, n }) {
  const c = cos(s.h), d = sin(s.h), u = world.surface(s.x, s.z, c, d, {}), lat = u.lat || 0, room = Math.max(0, freeHalf(world, u) - EDGE[kind]);
  const to = Math.max(-room, Math.min(room, lat + (k - (n - 1) / 2) * GAP[kind])) - lat; return { x: s.x - d * to, z: s.z + c * to };
}

// @sec: judges
const BESIDE = 11, WITH = 22, HOLD = TICK_HZ / 2;     // metres that count as together, and for sliding together; ticks two must slide at once before it pays
const PACK = MODE.group_crew.near / TICK_HZ, SLIDES = MODE.group_crew.slide / TICK_HZ;    // points a tick for each friend past the first
const d2 = (a, b) => (a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z);
/* A group run: near each other, and sliding at the same time. crew = [{ k, pose }], ticks = since the last call. */
function pack() {
  let team = 0, near = 0, slid = 0, slides = 0;
  return {
    step(crew, ticks) {
      const up = crew.filter((q) => q.pose.state !== STATE.BAIL && q.pose.speed > 3), sl = up.filter((q) => q.pose.state === STATE.SLIDE), count = (list, r) => list.filter((q) => list.some((o) => o !== q && d2(o.pose, q.pose) < r * r)).length;
      near = count(up, BESIDE); const n = count(sl, WITH); if (near > 1) team += PACK * (near - 1) * ticks;
      if (n > 1) { const was = slid; slid += ticks; if (slid >= HOLD) { if (was < HOLD) slides++; team += SLIDES * (n - 1) * ticks; } } else slid = 0;
    },
    end() {}, get team() { return Math.round(team); }, /** how many are together, and whether they are sliding */ get now() { return [near, slid >= HOLD ? 1 : 0]; }, get slides() { return slides; },
  };
}
/* The film car: friend 0 drives, the others are the stars. The same rules as filming skaters of the city (modes/film.js). */
export const LENS = Object.freeze({ far: 30, ahead: 0.75, side: 1.75, sideFar: 9 });
/* the same from one's own board, as in modes/follow.js: nearer, and looking the way one rolls. bump: this near ahead and to the side is a collision (m) */
const CAR = Object.freeze({ kind: 'car', lens: LENS, close: 8, long: 2.6, wide: 1.3 }), BOARD = Object.freeze({ kind: 'skater', lens: Object.freeze({ far: 18, ahead: 0.9, side: 2, sideFar: 9 }), close: 5, long: 0.6, wide: 0.6 });
const { base: BASE, most: MULT } = FILM, STEP = 3 * TICK_HZ, TAKE = 15 * TICK_HZ, GRACE = 1.5 * TICK_HZ, BUMP = 2 * TICK_HZ;
/// The best picture the car has of anyone: { shot, who, bump }. shot as in film.js: 0 none, 1 drift, 2 side, 3 close, 4 action, 5 rolling.
export function bestShot(world, car, stars, eye = CAR) {
  const way = eye === CAR ? car.yaw : car.h, seen = {}, c = cos(way), n = sin(way); let shot = 0, who = null, bump = false, worth = 0;
  for (const q of stars) {
    const v = q.pose, dx = v.x - car.x, dz = v.z - car.z; if (Math.abs(dx * c + dz * n) < eye.long && Math.abs(dz * c - dx * n) < eye.wide && (car.air || 0) < 1) bump = true;
    frameShot(world, car, v, way, eye.lens, seen); if (!seen.seen || v.state === STATE.BAIL) continue;
    const close = seen.d < eye.close, slide = v.state === STATE.SLIDE, mine = car.state === STATE.SLIDE, w = BASE * (close ? FILM.close : 1) * (seen.side ? FILM.side : 1) * (slide ? FILM.sliding : 1) * (mine ? FILM.mine : 1);
    if (w > worth) { worth = w; who = q; shot = slide ? 1 : seen.side ? 2 : close ? 3 : mine ? 4 : 5; }
  }
  return { shot, who, bump, worth };
}
const shoot = (eye) => (world) => {
  let paid = 0, take = 0, run = 0, miss = 0, bumped = 0, shot = 0; const mult = () => Math.min(MULT, 1 + Math.floor(run / STEP));
  const wrap = (ruined) => { paid += ruined ? take : take * mult(); take = run = miss = 0; };
  return {
    step(crew, ticks) {
      const car = crew.find((q) => q.k === 0); shot = 0; if (!car || car.pose.kind !== eye.kind) return; const o = bestShot(world, car.pose, crew.filter((q) => q !== car), eye);
      if (bumped > 0) bumped -= ticks; else if (o.bump) { bumped = BUMP; wrap(true); }
      if (bumped > 0 || !o.shot) { miss += ticks; if (miss >= GRACE) wrap(false); return; }
      shot = o.shot; miss = 0; take += o.worth * ticks; run += ticks; if (run >= TAKE) wrap(false);
    },
    end() { wrap(false); }, get team() { return Math.round(paid + take * mult()); }, get now() { return [shot, mult()]; },
  };
};

// @sec: events
const RULES = { race: { order: 'time' }, group: { one: true, judge: pack }, film: { one: true, eye: CAR, judge: shoot(CAR), seats: (k) => (k ? 'run' : 'film_crew'), lead: true },
  film_friend: { one: true, eye: BOARD, judge: shoot(BOARD), seats: () => 'run', lead: true }, drive_up: { seats: (k) => (k ? 'ride_along' : 'drive_up'), lone: true } }; // drive_up: a level's way back up, all in one car; whoever got in first drives
/// Can a crew do this together? hidden: it has no card in the menu, and is offered in the street.
export const forCrew = (meta) => Object.hasOwn(RULES, meta.id) || (!meta.hidden && meta.id !== 'freeskate');
export const rulesOf = (event) => RULES[event] || {};
/// The mode friend k plays.
export const seatOf = (event, k) => (rulesOf(event).seats ? rulesOf(event).seats(k) : event);
/// Is there nothing left to wait for? who = [{ k, state }], state: 'ride' | 'done' | 'out'. A film is over without its car, or without anyone to film; a drive without its driver or without a passenger.
export function isOver(event, who) {
  const on = who.filter((q) => q.state === 'ride'); if (!on.length) return true;
  const r = rulesOf(event); return !!(r.lead || r.lone) && (!on.some((q) => q.k === 0) || !on.some((q) => q.k > 0));
}

const FILMED = ranksOf('film_crew');
const num = (n) => Math.round(n).toLocaleString('en-US'), clock = (ms) => { const t = Math.round(ms / 100); return `${Math.floor(t / 600)}:${(t % 600 / 10).toFixed(1).padStart(4, '0')}`; };
/** What to say when everyone is done: { title, words }. who = [{ id, name, k, state, score, timeMs }], me = own id, team = the judge's points. */
export function verdict(event, who, team, me) {
  const r = rulesOf(event), called = (q) => (q.id === me ? 'You' : q.name), home = who.filter((q) => q.state === 'done'), out = who.filter((q) => q.state !== 'done');
  if (event === 'film') { const car = who.find((q) => q.k === 0), stars = who.filter((q) => q.k > 0); return { title: `That is a wrap, rank ${FILMED.find((f) => team >= f[0])[1]}`, words: `${num(team)} points together · ${car ? called(car) : 'Nobody'} filmed ${stars.map((q) => (q.id === me ? 'you' : q.name)).join(' and ')}` }; }
  if (event === 'film_friend') { const lead = who.find((q) => q.k === 0); return { title: 'That is a wrap', words: `${num(team)} points together · ${lead ? called(lead) : 'Nobody'} filmed ${who.filter((q) => q.k > 0).map((q) => (q.id === me ? 'you' : q.name)).join(' and ')}` }; }
  const rest = out.map((q) => `${called(q)} did not finish`); if (!home.length) return { title: 'Nobody finished', words: '' };
  if (r.one) { const own = home.reduce((n, q) => n + q.score, 0); return { title: out.length ? 'Run finished' : 'The whole crew made it', words: [`${num(own + team)} points together`, `${num(team)} of them for riding as one`, ...rest].join(' · ') }; }
  const time = r.order === 'time', best = home.sort((a, b) => (time ? a.timeMs - b.timeMs : b.score - a.score) || a.k - b.k), value = (q) => (time ? clock(q.timeMs) : num(q.score)), tie = best.length > 1 && value(best[0]) === value(best[1]);
  return { title: tie ? 'A dead heat' : `${called(best[0])} won`, words: [...best.map((q, i) => `${i + 1}. ${called(q)} ${value(q)}`), ...rest].join(' · ') };
}
