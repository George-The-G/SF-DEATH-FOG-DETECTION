/* Bumper car: 90 seconds loose in city traffic. Every car you hit throws you into the air spinning; hit the next one before the pile-up
   goes cold to multiply it. Only the player is thrown: traffic is the same on every device, so nothing here changes it. */
import { wrap, atan2 } from '../core/dmath.js';
import { TICK_HZ, SLOW_EVERY, STATE, EV, KIND } from '../core/const.js';
import { createPlayer, fillStatus, hashFields } from './util.js';

export const meta = { id: 'car', name: 'Bumper car', blurb: 'Hit traffic, fly, spin, and hit the next one before the pile-up goes cold. Waymos pay double.', kind: 'car', needsRoute: true, order: 50, cars: 25 }; // cars: on a level there are at least so many every five minutes while it lasts, whatever was chosen at the top (traffic/climb.js)

export const TIME = 90 * TICK_HZ;
const COUNT_IN = 3 * TICK_HZ, CHAIN = 6 * TICK_HZ, CHAIN_MAX = 10, AGAIN = 2 * TICK_HZ; // time to the next hit, and before the same car pays again
const MIN_HIT = 2.5, HIT = 300, PER_MS = 60, TURN = 1000, AIR = 250; // smallest crash (m/s), points per crash and per m/s, per full spin, per second of air
const WALL_MIN = 8, DRIVING = 4; // a crash counts only if you were doing this (m/s): sitting still to be rammed earns nothing
const OUT = 1.2 * TICK_HZ, BACK_V = 9;    // on a mountain road: this long beside the road after a landing puts the car back on it, rolling down (m/s)
const RANKS = [[100000, 'S'], [55000, 'A'], [25000, 'B'], [8000, 'C'], [0, 'D']];
const STILL = Object.freeze({ steer: 0, thr: 0, btn: 0 }), BRAKE = Object.freeze({ steer: 0, thr: -127, btn: 0 });

export function create(ctx) {
  let hitId = -1, hitV = 0, wallV = 0; // from the body's events during one step
  const emit = (type, a, b) => { if (type === EV.CAR_HIT && a > hitV) { hitV = a; hitId = b; } else if (type === EV.WALL_HIT) wallV = a; ctx.emit(type, a, b); };
  const p = createPlayer({ ...ctx, emit }, 'car'), { route, traffic } = ctx, status = {}, v = {};
  let t = -COUNT_IN, chain = 0, cold = 0, best = 0, hits = 0, waymos = 0, pot = 0, spin = 0, air = 0, yaw = 0, last = -1, lastT = 0, biggest = 0, out = 0; const mountain = !!traffic.floor, pt = {};

  /** Throw the car: up, spinning, with nitro back. */
  function launch(impact, side) {
    const s = p.body.s;
    if (s.state !== STATE.AIR) { s.vAir = s.gvy + Math.min(9, 2.5 + impact * 0.5); s.air = 0.05; s.state = STATE.AIR; s.airT = 0; s.slide = 0; yaw = s.h; spin = air = 0; }
    s.yawV = side * Math.min(9, 3 + impact * 0.35);
    p.body.addBoost(0.35);
  }
  /** Pay the pile-up: its points times its length. */
  function cash() {
    if (pot > 0) { const pts = pot * chain; p.score.add(pts); if (pts > biggest) biggest = pts; ctx.emit(EV.COMBO_BANK, pts, chain); }
    pot = chain = cold = 0;
  }
  function crash(tick) {
    if (hitId === last && t - lastT < AGAIN) return;
    last = hitId; lastT = t; hits++;
    traffic.view(hitId, (tick % SLOW_EVERY) / SLOW_EVERY, v);
    const waymo = v.kind === KIND.WAYMO; if (waymo) waymos++;
    chain = Math.min(CHAIN_MAX, chain + 1); if (chain > best) best = chain; cold = CHAIN;
    pot += Math.round((HIT + PER_MS * hitV) * (waymo ? 2 : 1));
    launch(hitV, hitId % 2 ? 1 : -1);
  }
  /** Spin and air pay when the car comes down. */
  function fly() {
    const s = p.body.s;
    if (s.state === STATE.AIR) { air++; const d = wrap(s.h - yaw); spin += d; yaw = s.h; return; }
    if (air > TICK_HZ / 2) {
      const turns = Math.floor((Math.abs(spin) + 0.5) / 6.283185307179586), pts = turns * TURN + Math.round(air * AIR / TICK_HZ);
      if (chain) pot += pts; else p.score.add(pts);
    }
    air = 0; spin = 0;
  }

  /** There is no street beside a mountain road to drive back from. */
  function backOn() {
    const s = p.body.s; if (s.state === STATE.AIR) return; out = s.onRoad ? 0 : out + 1; if (out < OUT) return;
    out = 0; const q = route.project(s.x, s.z, 0, route.length, pt), at = route.at(q.s, pt); p.body.place(at.x, at.z, atan2(at.tz, at.tx), BACK_V);
  }
  /* brake while rolling forwards, then leave the pedals alone: held back, a car reverses */
  const idle = () => (p.body.s.along > 0.5 ? BRAKE : STILL);
  const m = {
    body: p.body, score: p.score, actors: [], done: false, result: null, status,
    start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); fill(); },
    step(tick, input) {
      if (m.done) { p.step(tick, idle()); fill(); return; }
      if (t < 0) { p.step(tick, idle(), true); t++; if (t === 0) p.emit(EV.START); fill(); return; }
      t++; hitV = wallV = 0; hitId = -1; yaw = p.body.s.h;
      const was = p.body.s.speed;
      p.step(tick, input);
      fly(); if (mountain) backOn();
      if (hitV >= MIN_HIT && (was >= DRIVING || p.body.s.state === STATE.AIR)) crash(tick); else if (wallV >= WALL_MIN && was >= DRIVING && p.body.s.state !== STATE.AIR) launch(wallV * 0.5, tick % 2 ? 1 : -1);
      if (cold > 0 && p.body.s.state !== STATE.AIR && --cold === 0) cash();
      if (t >= TIME) finish();
      fill();
    },
    save: () => ({ ...p.save(), own: [t, chain, cold, best, hits, waymos, pot, spin, air, last, lastT, biggest, m.done ? 1 : 0, out], result: m.result }),
    load(o) { p.load(o); let d; [t, chain, cold, best, hits, waymos, pot, spin, air, last, lastT, biggest, d, out = 0] = o.own; m.done = d === 1; m.result = o.result; fill(); },
    hash: () => hashFields(p.hash(), t, chain, cold, best, hits, waymos, pot, spin, air, last, lastT, biggest, m.done ? 1 : 0, ...(mountain ? [out] : [])),
  };
  function finish() {
    m.done = true; cash(); p.score.bank();
    const score = p.score.total, ms = Math.round(t * 1000 / TICK_HZ);
    m.result = { title: 'Written off', timeMs: ms, score, bestCombo: biggest, rank: RANKS.find((r) => score >= r[0])[1], rows: [['Crashes', hits], ['Waymos', waymos], ['Longest pile-up', best]] };
    ctx.emit(EV.FINISH, score, ms);
  }
  function fill() {
    fillStatus(status, p);
    status.timeMs = Math.round(Math.max(0, t) * 1000 / TICK_HZ); status.limitMs = Math.round(TIME * 1000 / TICK_HZ); status.progress = Math.max(0, t) / TIME;
    if (m.done) status.score = m.result.score;
    if (pot > 0) { status.pot = pot; status.combo = chain; status.trick = 'PILE-UP'; }
    status.goal = m.done ? '' : t < 0 ? String(Math.ceil(-t / TICK_HZ)) : t < TICK_HZ ? 'Go' : '';
  }
  return m;
}
