/* Race: you against five rivals who skate by the same rules as you. You start at the back of the grid. Tuck in behind someone for a tow and a
   slingshot, and drift: slides and tricks fill twice the boost they do elsewhere. */
import { TICK_HZ, EV } from '../core/const.js';
import { clamp } from '../core/dmath.js';
import { createPack } from '../npc/pack.js';
import { createHill, ms } from './hill.js';
import { MODE } from '../sim/points.js';
import { short } from '../core/units.js';

export const meta = { id: 'race', name: 'Race', blurb: 'Six skaters, one hill. Slide for boost, tuck in for a tow, and be first down.', kind: 'skater', needsRoute: true, order: 14, density: 1 };

const RIVALS = 5, { prize: PRIZE, rankByPlace: RANKS } = MODE.race; // points and rank by place
/* the first place above this one that earns a better rank: 6th and 5th share a D */
export const nextPlace = (place) => {
  let p = place - 1; while (p > 0 && RANKS[p - 1] === RANKS[place - 1]) p--;
  return p > 0 ? `Finish ${ordinal(p)} for rank ${RANKS[p - 1]}` : 'You won. Beat your best score.';
};
const FRONT = 2.5 + 2 * (RIVALS - 1);          // m down the hill where the first of them stands
const PACE = [20, 18, 16.5, 15, 13.5];        // speed each rival is happy at on a clear street (m/s); the best starts at the front
const LANES = [0.6, 1.8, -0.2, 1.2, 2.2];       // metres right of the middle: this is a street with traffic on it
const EASE = [0.3, 0.36, 0.42, 0.5, 0.58], REACH = 90; // rivals 90 m ahead ease off by this share, so a slow skater still has someone to chase; those behind push up to 35% harder
const BRISK = 1.2;                               // with real speeds (world.real) a skater in a tuck goes much faster, so the rivals are happy that much quicker
const STROLL = 10;                             // m/s
const WAIT = 22, SLOWEST = 4.5;                 // the last two never get much further ahead of you than this (m), but do not stop for you (m/s)
const LONG = 3000, HOLD = [200, 130, 70];       // on a run longer than any in the city (m) gaps would grow for ever: there the front three get no further ahead than this (m)
export const ordinal = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

export function create(ctx) {
  const rivals = ctx.match ? 0 : RIVALS, pack = createPack(ctx, { count: rivals }), { route } = ctx; let place = rivals + 1, passes = 0; // against friends there is nobody else, and who won is not this device's to say (together.js)
  const emit = (type, a, b) => { if (type === EV.TRICK) H.p.body.addBoost(b / 2500); ctx.emit(type, a, b); };
  const H = createHill({ ...ctx, emit }, pack, {
    pack(tick, ghost, go) {
      pack.step(tick, ghost, H.p.body.s, (r, k) => {
        const gap = clamp((r.s - H.made) / REACH, -1, H.cut > 0 ? 0 : 1); // + ahead of the player. Nobody waits for one who cut a corner off
        r.want = !go || r.end ? 0 : (ctx.world.real ? BRISK : 1) * PACE[k] * (1 - (gap > 0 ? EASE[k] : 0.35) * gap); if (k > 2 && !H.cut && r.want && r.s - H.made > WAIT) r.want = clamp(H.p.body.s.speed + 1 - (r.s - H.made - WAIT) * 0.15, SLOWEST, r.want);
        const lead = r.s - H.made; if (k < 3 && route.length > LONG && !H.cut && r.want && lead > HOLD[k]) r.want = clamp(H.p.body.s.speed + 1 - (lead - HOLD[k]) * 0.05, SLOWEST, r.want);
        r.lane = LANES[k]; r.slide = 0;
        if (go && gap < -0.4) r.body.addBoost(0.0012);
      });
      for (const r of pack.riders) if (!r.end && route.length - r.s < 14) r.end = H.t; // same line as the player's
    },
    after() { const now = 1 + pack.riders.filter((r) => r.end || r.s > placed()).length; if (now < place) passes += place - now; place = now; },
    fill(st) { if (H.t < 0 || !rivals) return; st.goal = `${ordinal(place)} of ${RIVALS + 1}${H.draft.ready ? ' · slingshot ready' : H.draft.amount > 0.3 ? ' · in the tow' : ''}`; },
    finish() {
      if (!rivals) return { title: 'You are down', timeMs: ms(H.endT), score: H.p.score.total, bestCombo: H.p.stats.best, rows: [['Drifts', H.p.stats.drifts], ['Style points', H.p.score.total]] };
      const c = H.p.score, style = c.total, prize = PRIZE[place - 1], ends = pack.riders.filter((r) => r.end).map((r) => r.end), best = pack.riders.reduce((a, r) => (r.end && (!a || r.end < a.end) ? r : a), null);
      const chase = pack.riders.filter((r) => !r.end).reduce((a, r) => (!a || r.s > a.s ? r : a), null);
      const gap = place > 1 && best ? [`Behind ${best.name}`, `${((H.endT - Math.min(...ends)) / TICK_HZ).toFixed(1)} s`] : [`${place > 1 ? 'Behind' : 'Ahead of'} ${chase.name}`, short(Math.abs(placed() - chase.s))]; // behind someone still riding: only after a shortcut
      return { title: place === 1 ? 'You won' : `${ordinal(place)} place`, timeMs: ms(H.endT), score: style + prize, bestCombo: H.p.stats.best, rank: RANKS[place - 1], next: nextPlace(place),
        rows: [['Place', `${place} of ${RIVALS + 1}`], gap, ['Overtakes', passes], ['Slingshots', H.slings], ['Drifts', H.p.stats.drifts], ['Style points', style], ['Prize', prize]] };
    },
    save: () => [place, passes], load(o) { [place, passes] = o; },
  });
  /* where the clock puts the player among the others: the time for street left out, at the speed of a rival who is not in a hurry */
  function placed() { return H.made + H.cut - H.late / TICK_HZ * STROLL; }
  const m = H.m, start = m.start; m.front = rivals ? FRONT : 0; // the start line goes in front of this (render/course.js)
  m.start = () => { if (rivals) pack.grid(PACE.map((_, k) => [FRONT - 2 * k, k % 2 ? 1.3 : -1.3])); start(); };
  return m;
}
