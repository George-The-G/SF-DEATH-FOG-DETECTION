/* Bus line: drive a stretch of the real 19 (Potrero) or 66 (Golden Gate Heights) to Muni's scheduled times
   (tools/game/build_bus_lines.mjs; a hop too tight to drive in the game is lengthened). Stop at each stop, let
   riders on and off, do not leave early, and drive so they stay comfortable. */
import { atan2 } from '../core/dmath.js';
import { TICK_HZ, STATE, STREAM, EV, BTN } from '../core/const.js';
import { createPlayer, fillStatus, gotOut, hashFields } from './util.js';
import { MODE, ranksOf } from '../sim/points.js';
import { cabAssist, arrowTo, wedged } from './bus_crazy.js';
import { LINES } from './bus_line_data.js';
import { away } from '../core/units.js';

export const meta = { id: 'bus_line', name: 'Bus line', blurb: 'Potrero drives the 19, Sunset hills drive the 66. Keep to time, pick everyone up, drive gently.', kind: 'bus', needsRoute: true, order: 31 };

const COUNT_IN = 3 * TICK_HZ, GHOST = 4 * TICK_HZ,
  ZONE = 14, STOP_SPEED = 1.2, ZONE_H = 4, DOORS = 3 * TICK_HZ,   // stop within this, nearly still; doors take this long
  EARLY = 20, ON_TIME = 20, // seconds you may leave early or arrive late
  MISS_AFTER = 70, { stop: STOP_PTS, latePerS: LATE_PTS, earlyCost: EARLY_COST, comfort: COMFORT_PTS } = MODE.bus_line, // this close to the stop after: the one before is missed
  NOTE = 2 * TICK_HZ, GIVE_UP = 75;                               // a stop this many seconds overdue is dropped, so a shift always ends
const RANKS = ranksOf('bus_line'); // share of the points on offer
const dist = (ax, az, bx, bz) => Math.sqrt((bx - ax) * (bx - ax) + (bz - az) * (bz - az));
const secs = (s) => (s < 100 ? `${s} s` : mmss(s)); // short, and not to be taken for the clock
const mmss = (s) => `${s < 0 ? '-' : ''}${Math.floor(Math.abs(s) / 60)}:${String(Math.floor(Math.abs(s) % 60)).padStart(2, '0')}`;

/// The line for a route's hill, with each stop put on the street: { line, stops: [{ x, y, z, tx, tz, halfW, t }] }.
export function lineFor(world, route) {
  const def = LINES[String(route.zone || route.id).startsWith('potrero') ? 'potrero' : 'ggh'];
  const stops = def.stops.map(([x, z, t]) => {
    const r = world.nearestRoad(x, z, 60), q = r ? world.surface(r.x, r.z, r.tx, r.tz, {}) : world.surface(x, z, 0, 0, {});
    return { x: r ? r.x : x, z: r ? r.z : z, y: q.y, tx: r ? r.tx : 1, tz: r ? r.tz : 0, halfW: q.halfW || 5, t };
  });
  return { line: def.line, stops };
}

export function create(ctx) {
  let comfort = 100; // falls with knocks, hard braking and drifting
  const p = createPlayer({ ...ctx, emit: (type, a, b) => {
    if (type === EV.CAR_HIT || (type === EV.WALL_HIT && a > 3)) comfort = Math.max(0, comfort - 8);
    ctx.emit(type, a, b);
  } }, 'bus');
  p.body.s.hasDoors = 1; // the one-thumb controls name the doors swipe
  const { route, session, world } = ctx, { line, stops } = lineFor(world, route), status = {}, inp = { steer: 0, thr: 0, btn: 0 };
  const markers = { n: 0, x: [], z: [], h: [], state: [] };
  let t = -COUNT_IN, next = 0, doors = 0, arrived = -1, draws = 0, aboard = 0, waiting = 0, onTime = 0, missed = 0, early = 0, earned = 0, noteT = 0, note = '', endT = 0, lastV = 0, paid = 0; // paid: this stop's points and riders are settled, once

  const say = (text) => { note = text; noteT = NOTE; };
  const riders = () => { const r = ctx.rng(session.seed, STREAM.MODE, draws++); return next === 0 ? 2 + r.int(4) : r.int(5); };
  /* boarded and due: the posts move on to the following stop while the bus is still here */
  const free = () => arrived >= 0 && doors === 0 && next < stops.length - 1 && t / TICK_HZ >= stops[next].t - EARLY;
  const jam = { t: 0, x: 0, z: 0 };
  function refresh() {
    m.actors.length = 0; markers.n = 0;
    const lead = free() ? next + 1 : next;
    for (let k = lead; k < stops.length && k < lead + 2; k++) { const st = stops[k]; markers.x[markers.n] = st.x; markers.z[markers.n] = st.z; markers.h[markers.n] = atan2(st.tz, st.tx); markers.state[markers.n] = k === lead ? 0 : 1; markers.n++; }
    if (next >= stops.length) return;
    const st = stops[next], off = st.halfW + 1.3, face = atan2(-st.tx, st.tz);
    for (let k = 0; k < waiting; k++) {
      const along = (k - (waiting - 1) / 2) * 1.1, x = st.x - st.tz * off + st.tx * along, z = st.z + st.tx * off + st.tz * along;
      m.actors.push({ id: 2100000 + next * 8 + k, x, z, y: world.surface(x, z, st.tx, st.tz, {}, st.y).y, h: face, yaw: face, speed: 0, vx: 0, vz: 0, air: 0, state: STATE.STOPPED, slide: 0, kick: 0, tuck: 0, crouch: 0 });
    }
  }
  function advance() { next++; doors = 0; arrived = -1; paid = 0; if (next >= stops.length) finish(); else { waiting = riders(); } refresh(); }

  function stopStep() {
    const s = p.body.s, st = stops[next], here = dist(s.x, s.z, st.x, st.z) < ZONE && Math.abs(s.y - st.y) < ZONE_H, sec = t / TICK_HZ;
    if (sec > st.t + GIVE_UP && (arrived >= 0 ? doors === 0 : !here)) { // parked, lost or wandered off: on to the next stop
      if (!paid) { missed++; comfort = Math.max(0, comfort - 10); say('Missed a stop'); }
      advance(); return;
    }
    if (arrived < 0) {
      if (here && s.speed < STOP_SPEED) { // doors open
        arrived = t; doors = DOORS;
        if (paid) return; // back after pulling out with the doors open: just the doors again
        paid = 1; const late = sec - st.t; let pts = 0;
        if (next > 0) { pts = late <= ON_TIME ? STOP_PTS : Math.max(0, STOP_PTS - Math.round((late - ON_TIME) * LATE_PTS)); if (late <= ON_TIME) onTime++; pts += Math.round(COMFORT_PTS * comfort / 100); }
        const off = next === 0 ? 0 : next === stops.length - 1 ? aboard : ctx.rng(session.seed, STREAM.MODE, draws++).int(Math.min(aboard, 4) + 1);
        aboard += waiting - off; p.score.add(pts); earned += pts;
        if (off) ctx.emit(EV.DROPOFF, off, 0); if (waiting) ctx.emit(EV.PICKUP, waiting, pts); waiting = 0; refresh();
        say(next === 0 ? 'Doors open' : `${late > ON_TIME ? `${Math.round(late)} s late` : 'On time'} · +${pts}`);
      } else if (!here && next + 1 < stops.length) { // gone past: out of this stop's zone and nearer the one after
        const ahead = dist(s.x, s.z, stops[next + 1].x, stops[next + 1].z);
        if (ahead < MISS_AFTER && ahead < dist(s.x, s.z, st.x, st.z)) { if (!paid) { missed++; comfort = Math.max(0, comfort - 10); say('Missed a stop'); } advance(); }
      }
      return;
    }
    if (doors > 0) { if (here) doors--; else arrived = -1; return; } // pulled away with the doors open: stop again
    if (next === stops.length - 1) { advance(); return; }
    if (!here) { // leaving
      if (sec < st.t - EARLY) { early++; p.score.add(-Math.min(EARLY_COST, p.score.total)); say('Left early'); }
      advance();
    }
  }

  const m = {
    body: p.body, score: p.score, gates: markers, actors: [], done: false, result: null, status, line, stops,
    start() {
      const a = stops[0], b = stops[1], f = a.tx * (b.x - a.x) + a.tz * (b.z - a.z) < 0 ? -1 : 1;
      p.body.place(a.x, a.z, atan2(a.tz * f, a.tx * f), 0); waiting = riders(); refresh(); fill();
    },
    step(tick, input) {
      if (noteT > 0) noteT--;
      if (m.done) { inp.steer = 0; inp.btn = 0; inp.thr = p.body.s.along > 0.6 ? -127 : 0; p.step(tick, inp); fill(); return; }
      if (t < 0) { p.step(tick, { steer: 0, thr: 0, btn: 0 }, true); t++; if (t === 0) p.emit(EV.START); fill(); return; }
      const doorsKey = input.btn & ~p.body.s.btn & BTN.GRAB; // closing the doors by hand cuts the wait
      if (doorsKey && arrived >= 0 && doors > TICK_HZ / 3) doors = TICK_HZ / 3;
      t++; inp.steer = input.steer; inp.thr = input.thr; inp.btn = input.btn | (wedged(jam, p.body.s, input) ? BTN.RESPAWN : 0);
      p.step(tick, inp, t < GHOST); cabAssist(p.body.s, inp);
      if (arrived >= 0 && t % 15 === 0) refresh();
      const s = p.body.s;
      if (s.state === STATE.SLIDE) comfort = Math.max(0, comfort - 6 / TICK_HZ);
      if (lastV - s.speed > 8 / TICK_HZ) comfort = Math.max(0, comfort - 3 / TICK_HZ); // braking harder than the brakes alone: a knock
      lastV = s.speed;
      if (t % (5 * TICK_HZ) === 0) comfort = Math.min(100, comfort + 1);
      stopStep();
      fill();
    },
    /// Out of the bus before the end: what was earned so far is the result. False when it has hardly begun or is over. Called by the page between ticks.
    leave() { if (m.done || t <= 0) return false; finish(); gotOut(m.result); fill(); return true; },
    save: () => ({ ...p.save(), own: [t, next, doors, arrived, draws, aboard, waiting, onTime, missed, early, earned, noteT, endT, lastV, comfort, m.done ? 1 : 0, paid, jam.t, jam.x, jam.z], note, result: m.result }),
    load(o) {
      p.load(o); [t, next, doors, arrived, draws, aboard, waiting, onTime, missed, early, earned, noteT, endT, lastV, comfort] = o.own; m.done = o.own[15] === 1; paid = o.own[16]; [jam.t, jam.x, jam.z] = o.own.slice(17); note = o.note; m.result = o.result; refresh(); fill();
    },
    hash: () => hashFields(p.hash(), t, next, doors, arrived, draws, aboard, waiting, onTime, missed, early, earned, noteT, endT, lastV, comfort, m.done ? 1 : 0, paid, jam.t, jam.x, jam.z),
  };
  function finish() {
    m.done = true; endT = t; p.score.bank();
    const score = p.score.total, share = earned / ((stops.length - 1) * (STOP_PTS + COMFORT_PTS)), ms = Math.round(t * 1000 / TICK_HZ);
    m.result = { title: `Line ${line} finished`, timeMs: 0, score, bestCombo: p.stats.best, rank: RANKS.find((r) => share >= r[0])[1],
      // the rank comes from service points (on time and comfort), not the score shown
      next: (() => { const up = [...RANKS].reverse().find((r) => r[0] > share); return up ? `${Math.ceil(up[0] * (stops.length - 1) * (STOP_PTS + COMFORT_PTS) - earned)} more service points for rank ${up[1]}` : 'Top rank. Beat your best score.'; })(),
      rows: [['Stops on time', `${onTime} of ${stops.length - 1}`], ['Missed stops', missed], ['Left early', early], ['Comfort', `${Math.round(comfort)}%`], ['Trip time', mmss(ms / 1000)], ['Timetable', mmss(stops[stops.length - 1].t)]] };
    ctx.emit(EV.FINISH, score, ms);
  }
  function fill() {
    const s = p.body.s;
    fillStatus(status, p);
    status.timeMs = Math.round(Math.max(0, m.done ? endT : t) * 1000 / TICK_HZ);
    status.progress = next / stops.length;
    if (t < 0) { status.goal = String(Math.ceil(-t / TICK_HZ)); return; }
    if (noteT > 0 || next >= stops.length) { status.goal = note; return; }
    const st = stops[next], sec = t / TICK_HZ, d = dist(s.x, s.z, st.x, st.z), left = Math.round(st.t - sec);
    if (arrived >= 0) status.goal = doors > 0 ? `Line ${line} · boarding · ${aboard} aboard` : left > EARLY && next < stops.length - 1 ? `Wait ${secs(left - EARLY)}` : free() ? `Go ${arrowTo(s, stops[next + 1].x, stops[next + 1].z)}` : 'Go';
    else status.goal = d < ZONE ? 'Stop here!' : `${arrowTo(s, st.x, st.z)} ${next + 1}/${stops.length} · ${away(d, 0)} · ${left >= -ON_TIME ? left > 0 ? `${secs(left)} left` : 'now' : `${secs(-left)} late`}`;
  }
  return m;
}
