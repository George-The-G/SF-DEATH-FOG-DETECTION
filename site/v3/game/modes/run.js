/* Hill run: count in, skate the route from top to bottom, get a time, a score and a rank. */
import { atan2 } from '../core/dmath.js';
import { TICK_HZ, EV, BTN } from '../core/const.js';
import { createPlayer, fillStatus, hashFields } from './util.js';

export const meta = { id: 'run', name: 'Hill run', blurb: 'Top to bottom. Speed and tricks both count.', kind: 'skater', needsRoute: true, order: 10 };

const COUNT_IN = 3 * TICK_HZ, PAR_SPEED = 8, TIME_PTS = 20; // par is the time at 8 m/s; each second under it is worth 20 points
const LOOK_BACK = 25, LOOK_AHEAD = 90, NEAR = 30, END_R = 14; // progress only counts within 30 m of the route line
const RANKS = [[3000, 'S'], [1800, 'A'], [900, 'B'], [300, 'C'], [0, 'D']];
const IDLE = Object.freeze({ steer: 0, thr: -127, btn: 0 });

export function create(ctx) {
  const p = createPlayer(ctx, 'skater'), { route } = ctx, pr = {}, inp = { steer: 0, thr: 0, btn: 0 }, status = {};
  let t = -COUNT_IN, s = 0, quarter = 0, wrong = 0, endT = 0, held = 0;
  const m = {
    body: p.body, score: p.score, actors: [], done: false, result: null, status,
    start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); fill(); },
    step(tick, input) {
      if (m.done) { p.step(tick, IDLE); return; }
      if (t < 0) { p.step(tick, IDLE); t++; if (t === 0) p.emit(EV.START); fill(); return; }
      const reset = input.btn & ~held & BTN.RESPAWN; held = input.btn; t++;
      if (reset) { const a = route.at(s, pr); p.body.place(a.x, a.z, atan2(a.tz, a.tx), 0); p.emit(EV.RESPAWN); } // back to where you left the route, so the run can always be finished
      inp.steer = input.steer; inp.thr = input.thr; inp.btn = input.btn & ~BTN.RESPAWN; p.step(tick, inp);
      const b = p.body.s; route.project(b.x, b.z, Math.max(0, s - LOOK_BACK), Math.min(route.length, s + LOOK_AHEAD), pr);
      if (pr.d < NEAR && pr.s > s) s = pr.s;
      wrong = pr.d > 60 || (b.speed > 2 && b.vx * pr.tx + b.vz * pr.tz < -1) ? wrong + 1 : 0;
      const q = Math.floor(s / route.length * 4); if (q > quarter && q < 4) { quarter = q; p.emit(EV.CHECKPOINT, q); }
      const ex = b.x - route.end.x, ez = b.z - route.end.z;
      if (route.length - s < END_R && ex * ex + ez * ez < 4 * END_R * END_R) finish();
      fill();
    },
    save: () => ({ ...p.save(), own: [t, s, quarter, wrong, endT, m.done ? 1 : 0, held], result: m.result }),
    load(o) { p.load(o); [t, s, quarter, wrong, endT] = o.own; m.done = o.own[5] === 1; held = o.own[6]; m.result = o.result; fill(); },
    hash: () => hashFields(p.hash(), t, s, quarter, wrong, endT, m.done ? 1 : 0, held),
  };
  const ms = (n) => Math.round(n * 1000 / TICK_HZ);
  function finish() {
    m.done = true; endT = t; s = route.length;
    const c = p.score, trick = c.total + Math.round(c.pending * c.multiplier); // an open combo counts when you cross the line
    const bonus = Math.max(0, Math.round((route.length / PAR_SPEED - t / TICK_HZ) * TIME_PTS)), score = trick + bonus;
    m.result = { title: 'Run finished', timeMs: ms(t), score, bestCombo: c.bestCombo || 0, tricks: c.tricks || 0, rank: RANKS.find((r) => score >= r[0])[1], rows: [['Tricks', trick], ['Time bonus', bonus]] };
    ctx.emit(EV.FINISH, score, m.result.timeMs);
  }
  function fill() {
    fillStatus(status, p.body.s, p.score); if (m.done) status.score = m.result.score;
    status.timeMs = Math.max(0, ms(m.done ? endT : t)); status.progress = s / route.length; status.wrongWay = wrong > TICK_HZ;
    status.goal = t < 0 ? String(Math.ceil(-t / TICK_HZ)) : t < TICK_HZ ? 'Go' : '';
  }
  return m;
}
