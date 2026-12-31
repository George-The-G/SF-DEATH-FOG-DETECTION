/* Film a friend: ride down with a computer skater and film them from your own board, top to bottom. They were asked before the start, so there is no asking here:
   the camera is on whenever you are near them. They skate by the player's own rules (npc/pack.js), keep a little ahead at your pace, and wait when you drop back.
   The picture is judged by follow.js, as when you film somebody in the open world. */
import { createPack } from '../npc/pack.js';
import { NPC } from '../npc/skaters.js';
import { createFollow, FILM } from './follow.js';
import { createHill, ms } from './hill.js';
import { MODE, ranksOf } from '../sim/points.js';
import { short } from '../core/units.js';

export const meta = { id: 'film_friend', name: 'Film a friend', blurb: 'Skate down behind a friend and keep them in the shot. Get close, get beside them.', kind: 'skater', needsRoute: true, order: 42, density: 1, hidden: true }; // hidden: offered at the top of a level (world/activities.js), not in the mode menu

const LEAD = 8, PULL = 0.35;      // they like to be this far ahead of you (m), and close or open the gap at this rate (m/s per m)
const ROLL = 7, WAIT = 35;        // they set off at this speed (m/s), and stand still once you are this far behind (m)
const LEFT = 70, BACK = 30;       // one who fell and is left this far behind comes back this far behind you, out of the picture (m)
const RIGHT = 1.4;                // their line, right of the middle (m)
const HOME = MODE.film_friend.home;                // points for coming down together
const RANKS = ranksOf('film_friend'); // points per metre of route

export function create(ctx) {
  const pack = createPack(ctx, { count: 1 }), { route } = ctx, friend = pack.riders[0]; let shot = 0, rolled = 0, film = null;
  const down = () => H.made + H.cut; // where you are on the road: made alone leaves out what a short cut skipped
  const H = createHill(ctx, pack, {
    pack(tick, ghost, go) {
      const s = H.p.body.s, gap = friend.s - down(); // + when they are ahead
      if (go && gap < -LEFT) pack.put(friend, H.s - BACK, RIGHT, s.speed);
      pack.step(tick, ghost, s, (r) => {
        r.lane = RIGHT; r.slide = 0;
        if (!go || r.end) { r.want = 0; return; }
        r.want = gap > WAIT ? 0 : Math.max(gap < WAIT / 2 ? ROLL : 3.5, s.speed + (LEAD - gap) * PULL);
      });
      if (!friend.end && route.length - friend.s < 14) friend.end = H.t;
      if (go && !H.m.done) { film.with(0); film.step(tick); rolled++; if (film.framed) shot++; }
    },
    after() {},
    fill(st) { if (H.t >= 0 && !H.m.done) film.fill(st); if (H.t >= 0 && film.state !== FILM.ON && !H.m.done) st.goal = `${friend.name} is ${short(Math.abs(friend.s - down()))} ${friend.s > down() ? 'ahead' : 'behind'}`; },
    finish() {
      film.drop(); const near = Math.abs(friend.s - down()) < WAIT; if (near) H.p.score.add(HOME); const score = H.p.score.total;
      return { title: near ? 'You both got down' : 'You are down', timeMs: ms(H.endT), score, bestCombo: H.p.stats.best, rank: RANKS.find((r) => score >= r[0] * route.length)[1], ranks: RANKS.map(([perM, letter]) => [Math.ceil(perM * route.length), letter]),
        rows: [['In the shot', `${Math.round(shot * 100 / Math.max(1, rolled))}%`], ['Drifts', H.p.stats.drifts], ...(near ? [['Down together', HOME]] : [])] };
    },
    save: () => [shot, rolled, ...film.save()], load(o) { [shot, rolled] = o; film.load(o.slice(2)); },
  });
  /* the friend, as the list of skaters follow.js looks at */
  const them = { n: 1, near: (x, z, r, out) => { out.length = 0; return out; }, view: (i, a, out) => Object.assign(out, friend.body.s, { npc: NPC.SKATE, hidden: false }) };
  film = createFollow({ ...ctx, npc: them, crowd: null }, H.p);
  const m = H.m, start = m.start; m.film = film; m.gates = film.gates;
  m.start = () => { pack.grid([[LEAD, RIGHT]]); start(); };
  return m;
}
