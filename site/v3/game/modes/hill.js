/* The frame shared by the modes ridden with others from the top of a hill to the bottom (group.js, race.js): count-in, progress, reset, wrong way, finish.
   The mode hands in hooks: pack(tick, ghost, go) moves the others, after() scores a tick of play, fill(status) and finish() add what is its own,
   and save() and load(o) carry its numbers. */
import { atan2 } from '../core/dmath.js';
import { TICK_HZ, EV, BTN, STATE } from '../core/const.js';
import { fillStatus, hashFields } from './util.js';
import { createSkater } from './skater.js';
import { layClimbs, climbCue } from './climbs.js';
import { createAlong } from './along.js';
import { createDraft } from '../npc/pack.js';

const COUNT_IN = 3 * TICK_HZ, GHOST = 4 * TICK_HZ, END_R = 14, // as in run.js
  SAFE = 3.5 * TICK_HZ; // after a fall cars pass through you, or one coming up the hill knocks you down again and again
const IDLE = Object.freeze({ steer: 0, thr: -127, btn: 0 });
export const ms = (n) => Math.round(n * 1000 / TICK_HZ);

/** ctx.emit may be wrapped by the mode. pack from npc/pack.js. */
export function createHill(ctx, pack, hooks) {
  const p = createSkater({ ...ctx, npc: pack.withCrowd(ctx.npc) }), { route } = ctx, { block } = p, draft = createDraft(), climbs = layClimbs(route, ctx.world), way = createAlong(route), pr = {}, inp = { steer: 0, thr: 0, btn: 0 }, status = {};
  let t = -COUNT_IN, s = 0, quarter = 0, wrong = 0, endT = 0, held = 0, slings = 0, safe = 0;
  const H = {
    p, pack, block, draft, status, get t() { return t; }, get s() { return s; }, /* what rivals are measured against */ get made() { return way.made; }, get cut() { return way.cut; }, get late() { return way.late; }, get endT() { return endT; }, get slings() { return slings; },
    m: {
      body: p.body, score: p.score, actors: pack.actors, climbs, pack, block, done: false, result: null, status,
      start() { p.body.place(route.start.x, route.start.z, route.start.h, 0); fill(); },
      step(tick, input) {
        const ghost = t < GHOST, racing = t >= 0 && !H.m.done; let use = IDLE;
        if (racing) {
          const reset = input.btn & ~held & BTN.RESPAWN; held = input.btn;
          if (reset) { const a = route.at(s, pr); p.body.place(a.x, a.z, atan2(a.tz, a.tx), 0); p.emit(EV.RESPAWN); }
          inp.steer = input.steer; inp.thr = input.thr; inp.btn = input.btn & ~BTN.RESPAWN; inp.intent = input.intent; use = inp;
        }
        if (safe > 0) safe--; else if (p.body.s.state === STATE.BAIL) safe = SAFE;
        p.step(tick, use, ghost || safe > 0); if (racing && draft.step(p.body.s, pack.actors)) slings++;
        t++; if (t === 0) p.emit(EV.START);
        hooks.pack(tick, ghost, t > 0);
        if (racing) {
          const b = p.body.s; way.step(b, pr); s = way.s;
          wrong = pr.d > 60 || (b.speed > 2 && b.vx * pr.tx + b.vz * pr.tz < -1) ? wrong + 1 : 0;
          const q = Math.floor(s / route.length * 4); if (q > quarter && q < 4) { quarter = q; p.emit(EV.CHECKPOINT, q); }
          hooks.after();
          const ex = b.x - route.end.x, ez = b.z - route.end.z;
          if (route.length - s < END_R && ex * ex + ez * ez < 4 * END_R * END_R) { H.m.done = true; endT = t + way.late; way.end(); s = way.s; p.score.bank(); H.m.result = hooks.finish(); ctx.emit(EV.FINISH, H.m.result.score, H.m.result.timeMs); }
        }
        fill();
      },
      save: () => ({ ...p.save(), own: [t, s, quarter, wrong, endT, H.m.done ? 1 : 0, held, slings, safe], pack: pack.save(), way: way.save(), draft: draft.save(), extra: hooks.save(), result: H.m.result }),
      load(o) { p.load(o); let d; [t, s, quarter, wrong, endT, d, held, slings, safe] = o.own; H.m.done = d === 1; pack.load(o.pack); way.load(o.way); draft.load(o.draft); hooks.load(o.extra); H.m.result = o.result; fill(); },
      hash: () => hashFields(way.hash(pack.hash(p.hash())), t, s, quarter, wrong, endT, H.m.done ? 1 : 0, held, slings, safe, ...draft.save(), ...hooks.save()),
    },
  };
  function fill() {
    fillStatus(status, p); status.timeMs = Math.max(0, ms(H.m.done ? endT : t + way.late)); status.progress = s / route.length; status.wrongWay = wrong > TICK_HZ;
    status.goal = t < 0 ? String(Math.ceil(-t / TICK_HZ)) : ''; status.cue = t < 0 || H.m.done ? '' : way.cue || climbCue(climbs, s, p.body.s); hooks.fill(status); if (H.m.done) status.score = H.m.result.score;
  }
  return H;
}
