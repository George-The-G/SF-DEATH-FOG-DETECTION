/* Hill run: count in, skate the route from top to bottom, get a time, a score and a rank. */
import { atan2 } from '../core/dmath.js';
import { TICK_HZ, EV, BTN } from '../core/const.js';
import { fillStatus, hashFields } from './util.js';
import { createSkater } from './skater.js';
import { createGates } from './gates.js';
import { layClimbs, climbCue } from './climbs.js';
import { createAlong } from './along.js';
import { MODE, ranksOf } from '../sim/points.js';

export const meta = { id: 'run', name: 'Hill run', blurb: 'Top to bottom. Drift through the gates, link slides for boost, and beat the clock.', kind: 'skater', needsRoute: true, order: 10, density: 1 };

const COUNT_IN = 3 * TICK_HZ, GHOST = 4 * TICK_HZ, // cars cannot hit you while you wait and for the first 4 s
  { parSpeed: PAR_SPEED, timePts: TIME_PTS } = MODE.run; // par is the time at that speed; each second under it pays
const END_R = 14;
const RANKS = ranksOf('run'); // points per metre of route: about 120,000 for an S on the 930 m Potrero run
const IDLE = Object.freeze({ steer: 0, thr: -127, btn: 0 });

export function create(ctx) {
  const p = createSkater(ctx), { route } = ctx, pr = {}, inp = { steer: 0, thr: 0, btn: 0 }, status = {}, gates = createGates(route, ctx.world, p.score, p.emit), climbs = layClimbs(route, ctx.world), way = createAlong(route);
  let t = -COUNT_IN, s = 0, quarter = 0, wrong = 0, endT = 0, held = 0;
  const m = {
    body: p.body, score: p.score, gates: gates.gates, climbs, actors: [], done: false, result: null, status,
    start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); fill(); },
    step(tick, input) {
      if (m.done) { p.step(tick, IDLE); return; }
      if (t < 0) { p.step(tick, IDLE, true); t++; if (t === 0) p.emit(EV.START); fill(); return; }
      const reset = input.btn & ~held & BTN.RESPAWN; held = input.btn; t++;
      if (reset) { const a = route.at(s, pr); p.body.place(a.x, a.z, atan2(a.tz, a.tx), 0); p.emit(EV.RESPAWN); } // back to where you left the route, so the run can always be finished
      inp.steer = input.steer; inp.thr = input.thr; inp.btn = input.btn & ~BTN.RESPAWN; inp.intent = input.intent; p.step(tick, inp, t < GHOST);
      const b = p.body.s; way.step(b, pr); s = way.s;
      gates.step(b, s);
      wrong = pr.d > 60 || (b.speed > 2 && b.vx * pr.tx + b.vz * pr.tz < -1) ? wrong + 1 : 0;
      const q = Math.floor(s / route.length * 4); if (q > quarter && q < 4) { quarter = q; p.emit(EV.CHECKPOINT, q); }
      const ex = b.x - route.end.x, ez = b.z - route.end.z;
      if (route.length - s < END_R && ex * ex + ez * ez < 4 * END_R * END_R) finish();
      fill();
    },
    save: () => ({ ...p.save(), own: [t, s, quarter, wrong, endT, m.done ? 1 : 0, held], gates: gates.save(), way: way.save(), result: m.result }),
    load(o) { p.load(o); [t, s, quarter, wrong, endT] = o.own; m.done = o.own[5] === 1; held = o.own[6]; m.result = o.result; gates.load(o.gates); way.load(o.way); fill(); },
    hash: () => hashFields(way.hash(gates.hash(p.hash())), t, s, quarter, wrong, endT, m.done ? 1 : 0, held),
  };
  const ms = (n) => Math.round(n * 1000 / TICK_HZ);
  function finish() {
    m.done = true; endT = t + way.late; way.end(); s = way.s;
    const c = p.score; c.bank(); const trick = c.total; // an open combo counts when you cross the line
    const bonus = Math.max(0, Math.round((route.length / PAR_SPEED - endT / TICK_HZ) * TIME_PTS)), score = trick + bonus;
    m.result = { title: 'Run finished', timeMs: ms(endT), score, bestCombo: p.stats.best, rank: RANKS.find((r) => score >= r[0] * route.length)[1],
      ranks: RANKS.map(([perM, letter]) => [Math.ceil(perM * route.length), letter]), stats: { gates: gates.gates.n, chain: gates.best, drifts: p.stats.drifts }, rows: [['Gates', `${gates.hits} of ${gates.gates.n}`], ['Longest chain', gates.best], ['Drifts', p.stats.drifts], ['Tricks', p.stats.tricks], ...(p.block.stats.let ? [['Skaters let through', p.block.stats.let]] : []), ['Style points', trick], ['Time bonus', bonus]] };
    ctx.emit(EV.FINISH, score, m.result.timeMs);
  }
  function fill() {
    fillStatus(status, p); if (m.done) status.score = m.result.score;
    status.timeMs = Math.max(0, ms(m.done ? endT : t + way.late)); status.progress = s / route.length; status.wrongWay = wrong > TICK_HZ;
    status.goal = t < 0 ? String(Math.ceil(-t / TICK_HZ)) : t < TICK_HZ ? 'Go' : ''; status.cue = t < 0 || m.done ? '' : way.cue || climbCue(climbs, s, p.body.s); p.block.fill(status);
  }
  return m;
}
